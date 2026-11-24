using System.Text.Json;
using DeutschShikhi.Content.Api.Data;
using DeutschShikhi.Content.Api.Importing;
using Microsoft.EntityFrameworkCore;

namespace DeutschShikhi.Content.Api.Vocabulary;

/// <summary>
/// Loads vocabulary files (content-samples/vocabulary/&lt;LEVEL&gt;/*.json) into the database.
/// Every file is checked against vocabulary.schema.json first; if anything is wrong nothing is
/// written. Entries are matched by word and part of speech, so ids survive a re-import; entries
/// missing from the files are removed.
/// </summary>
public sealed partial class VocabularyImporter(ContentDbContext db, TimeProvider time, ILogger<VocabularyImporter> logger)
{
    public const string SchemaFileName = "vocabulary.schema.json";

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
        var schema = await ImportFiles.LoadSchemaAsync(directory, SchemaFileName, problems, cancellationToken);
        if (schema is null)
        {
            return (entries, problems);
        }

        var seen = new Dictionary<(string, string), string>();

        foreach (var (level, path) in ImportFiles.LevelFiles(directory))
        {
            var name = Path.GetRelativePath(directory, path);
            using var document = await ImportFiles.ParseAsync(path, name, problems, cancellationToken);
            if (document is null || !ImportFiles.Validate(schema, document, name, "vocabulary", problems))
            {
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
                    entries.Add((dto, entries.Count, ImportFiles.Hash(JsonSerializer.Serialize(dto, Json))));
                }
            }
        }

        return (entries, problems);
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

    [LoggerMessage(Level = LogLevel.Warning, Message = "Vocabulary import rejected: {Count} problems, nothing was written.")]
    private static partial void LogRejected(ILogger logger, int count);

    [LoggerMessage(Level = LogLevel.Error, Message = "Vocabulary import: {File} {Location}: {Message}")]
    private static partial void LogProblem(ILogger logger, string file, string location, string message);

    [LoggerMessage(Level = LogLevel.Information,
        Message = "Vocabulary imported: {Added} added, {Updated} updated, {Removed} removed, {Unchanged} unchanged.")]
    private static partial void LogImported(ILogger logger, int added, int updated, int removed, int unchanged);
}
