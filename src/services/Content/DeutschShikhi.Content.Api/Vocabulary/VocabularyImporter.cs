using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using DeutschShikhi.Content.Api.Data;
using Json.Schema;
using Microsoft.EntityFrameworkCore;

namespace DeutschShikhi.Content.Api.Vocabulary;

public sealed record ImportProblem(string File, string Location, string Message);

public sealed record ImportReport(int Added, int Updated, int Removed, int Unchanged, IReadOnlyList<ImportProblem> Problems)
{
    public bool Succeeded => Problems.Count == 0;
}

/// <summary>
/// Loads vocabulary files (content-samples/vocabulary/&lt;LEVEL&gt;/*.json) into the database.
/// Every file is checked against vocabulary.schema.json first; if anything is wrong nothing is
/// written. Entries are matched by word and part of speech, so ids survive a re-import; entries
/// missing from the files are removed.
/// </summary>
public sealed partial class VocabularyImporter(ContentDbContext db, TimeProvider time, ILogger<VocabularyImporter> logger)
{
    public const string SchemaFileName = "vocabulary.schema.json";

    private static readonly string[] Levels = ["A1", "A2", "B1", "B2", "C1", "C2"];
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<ImportReport> ImportAsync(string directory, CancellationToken cancellationToken)
    {
        var (incoming, problems) = await ReadAsync(directory, cancellationToken);
        if (problems.Count > 0)
        {
            LogRejected(logger, problems.Count);
            foreach (var problem in problems.Take(50))
            {
                LogProblem(logger, problem.File, problem.Location, problem.Message);
            }

            return new ImportReport(0, 0, 0, 0, problems);
        }

        var existing = await db.Vocabulary.ToDictionaryAsync(e => (e.Word, e.PartOfSpeech), cancellationToken);
        var now = time.GetUtcNow();
        int added = 0, updated = 0, unchanged = 0;

        foreach (var (dto, sortOrder, hash) in incoming)
        {
            if (existing.Remove((dto.Word, dto.PartOfSpeech), out var entry))
            {
                if (entry.ContentHash == hash && entry.SortOrder == sortOrder)
                {
                    unchanged++;
                    continue;
                }

                Apply(entry, dto, sortOrder, hash, now);
                updated++;
            }
            else
            {
                entry = new VocabularyEntry
                {
                    Id = Guid.CreateVersion7(),
                    Level = dto.Level,
                    Topic = dto.Topic,
                    Word = dto.Word,
                    PartOfSpeech = dto.PartOfSpeech,
                    MeaningBn = dto.Meanings.Bn,
                    ContentHash = hash,
                };
                Apply(entry, dto, sortOrder, hash, now);
                db.Vocabulary.Add(entry);
                added++;
            }
        }

        db.Vocabulary.RemoveRange(existing.Values);
        await db.SaveChangesAsync(cancellationToken);

        var report = new ImportReport(added, updated, existing.Count, unchanged, []);
        LogImported(logger, added, updated, existing.Count, unchanged);
        return report;
    }

    private static async Task<(List<(VocabularyDto Dto, int SortOrder, string Hash)>, List<ImportProblem>)> ReadAsync(
        string directory, CancellationToken cancellationToken)
    {
        var problems = new List<ImportProblem>();
        var entries = new List<(VocabularyDto, int, string)>();
        var schemaPath = Path.Combine(directory, SchemaFileName);
        if (!File.Exists(schemaPath))
        {
            problems.Add(new ImportProblem(SchemaFileName, "", $"Schema not found in {directory}."));
            return (entries, problems);
        }

        // A fresh registry per import: the global one refuses a second schema with the same $id.
        var schema = JsonSchema.FromText(
            await File.ReadAllTextAsync(schemaPath, cancellationToken),
            new BuildOptions { SchemaRegistry = new SchemaRegistry() });
        var seen = new Dictionary<(string, string), string>();

        foreach (var level in Levels)
        {
            var levelDirectory = Path.Combine(directory, level);
            if (!Directory.Exists(levelDirectory))
            {
                continue;
            }

            foreach (var path in Directory.GetFiles(levelDirectory, "*.json").Order(StringComparer.Ordinal))
            {
                var name = Path.GetRelativePath(directory, path);
                using var document = await ParseAsync(path, name, problems, cancellationToken);
                if (document is null)
                {
                    continue;
                }

                var result = schema.Evaluate(document.RootElement, new EvaluationOptions { OutputFormat = OutputFormat.List });
                if (!result.IsValid)
                {
                    problems.AddRange(SchemaErrors(name, result));
                    continue;
                }

                var index = 0;
                foreach (var element in document.RootElement.EnumerateArray())
                {
                    var dto = element.Deserialize<VocabularyDto>(Json)!;
                    var location = $"[{index++}]";
                    if (dto.Level != level)
                    {
                        problems.Add(new ImportProblem(name, location, $"Level {dto.Level} is in the {level} folder."));
                    }
                    else if (seen.TryGetValue((dto.Word, dto.PartOfSpeech), out var first))
                    {
                        problems.Add(new ImportProblem(name, location, $"'{dto.Word}' ({dto.PartOfSpeech}) is already in {first}."));
                    }
                    else
                    {
                        seen[(dto.Word, dto.PartOfSpeech)] = name;
                        // Hash the parsed entry, not the file text, so re-formatting a file changes nothing.
                        entries.Add((dto, entries.Count, Hash(JsonSerializer.Serialize(dto, Json))));
                    }
                }
            }
        }

        return (entries, problems);
    }

    private static async Task<JsonDocument?> ParseAsync(
        string path, string name, List<ImportProblem> problems, CancellationToken cancellationToken)
    {
        try
        {
            await using var stream = File.OpenRead(path);
            return await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
        }
        catch (JsonException error)
        {
            problems.Add(new ImportProblem(name, $"line {error.LineNumber + 1}", error.Message));
            return null;
        }
    }

    /// <summary>Keywords that only summarise failures further down; the real reason is reported there.</summary>
    private static readonly HashSet<string> SummaryKeywords = ["items", "prefixItems", "properties", "allOf", "anyOf", "oneOf", "$ref", "then", "else"];

    private static IEnumerable<ImportProblem> SchemaErrors(string file, EvaluationResults result)
    {
        // "if" branches that do not match are not failures, so they are left out too.
        var details = (result.Details ?? [])
            .Where(d => d.Errors is { Count: > 0 } && !d.EvaluationPath.ToString().Contains("/if", StringComparison.Ordinal))
            .ToList();
        if (details.Count == 0)
        {
            yield return new ImportProblem(file, "", "Does not match the vocabulary schema.");
            yield break;
        }

        foreach (var detail in details.Take(20))
        {
            foreach (var (keyword, message) in detail.Errors!)
            {
                if (!SummaryKeywords.Contains(keyword))
                {
                    yield return new ImportProblem(file, detail.InstanceLocation.ToString(), message);
                }
            }
        }
    }

    private static void Apply(VocabularyEntry entry, VocabularyDto dto, int sortOrder, string hash, DateTimeOffset now)
    {
        entry.Level = dto.Level;
        entry.Topic = dto.Topic;
        entry.Article = dto.Article;
        entry.Plural = dto.Plural;
        entry.PluralOnly = dto.PluralOnly;
        entry.MeaningBn = dto.Meanings.Bn;
        entry.MeaningEn = dto.Meanings.En;
        entry.Examples = [.. (dto.Examples ?? []).Select(e => new Example { De = e.De, Bn = e.Bn, En = e.En })];
        entry.Verb = dto.Verb is null ? null : new VerbForms
        {
            Reflexive = dto.Verb.Reflexive,
            SeparablePrefix = dto.Verb.SeparablePrefix,
            Auxiliary = dto.Verb.Auxiliary,
            Praesens = new PresentTense
            {
                Ich = dto.Verb.Praesens.Ich,
                Du = dto.Verb.Praesens.Du,
                Er = dto.Verb.Praesens.Er,
                Wir = dto.Verb.Praesens.Wir,
                Ihr = dto.Verb.Praesens.Ihr,
                Sie = dto.Verb.Praesens.Sie,
            },
            Praeteritum = dto.Verb.Praeteritum,
            Partizip2 = dto.Verb.Partizip2,
        };
        entry.Audio = dto.Audio;
        entry.Source = dto.Source is null ? null : new SourceInfo { Name = dto.Source.Name, Url = dto.Source.Url, License = dto.Source.License };
        entry.NeedsReview = [.. dto.NeedsReview ?? []];
        entry.SortOrder = sortOrder;
        entry.ContentHash = hash;
        entry.UpdatedAt = now;
    }

    private static string Hash(string json) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(json)));

    [LoggerMessage(Level = LogLevel.Warning, Message = "Vocabulary import rejected: {Count} problems, nothing was written.")]
    private static partial void LogRejected(ILogger logger, int count);

    [LoggerMessage(Level = LogLevel.Error, Message = "Vocabulary import: {File} {Location}: {Message}")]
    private static partial void LogProblem(ILogger logger, string file, string location, string message);

    [LoggerMessage(Level = LogLevel.Information,
        Message = "Vocabulary imported: {Added} added, {Updated} updated, {Removed} removed, {Unchanged} unchanged.")]
    private static partial void LogImported(ILogger logger, int added, int updated, int removed, int unchanged);
}
