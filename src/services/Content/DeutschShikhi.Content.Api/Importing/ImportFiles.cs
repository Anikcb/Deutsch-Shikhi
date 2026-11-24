using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Json.Schema;

namespace DeutschShikhi.Content.Api.Importing;

/// <summary>A reason an import was rejected: which file, where in it, and what is wrong.</summary>
public sealed record ImportProblem(string File, string Location, string Message);

/// <summary>What an import changed. With any problem, nothing was written.</summary>
public sealed record ImportReport(int Added, int Updated, int Removed, int Unchanged, IReadOnlyList<ImportProblem> Problems)
{
    public bool Succeeded => Problems.Count == 0;
}

/// <summary>Reading and schema-checking the JSON content files shared by all importers.</summary>
internal static class ImportFiles
{
    public static readonly string[] Levels = ["A1", "A2", "B1", "B2", "C1", "C2"];

    /// <summary>Keywords that only summarise failures further down; the real reason is reported there.</summary>
    private static readonly HashSet<string> SummaryKeywords =
        ["items", "prefixItems", "properties", "allOf", "anyOf", "oneOf", "$ref", "then", "else"];

    /// <summary>Loads a schema; null (with a problem added) when the file is missing.</summary>
    public static async Task<JsonSchema?> LoadSchemaAsync(
        string directory, string fileName, List<ImportProblem> problems, CancellationToken cancellationToken)
    {
        var path = Path.Combine(directory, fileName);
        if (!File.Exists(path))
        {
            problems.Add(new ImportProblem(fileName, "", $"Schema not found in {directory}."));
            return null;
        }

        // A fresh registry per import: the global one refuses a second schema with the same $id.
        return JsonSchema.FromText(
            await File.ReadAllTextAsync(path, cancellationToken),
            new BuildOptions { SchemaRegistry = new SchemaRegistry() });
    }

    /// <summary>The level folders that exist, in CEFR order, each with its JSON files in name order.</summary>
    public static IEnumerable<(string Level, string Path)> LevelFiles(string directory)
    {
        foreach (var level in Levels)
        {
            var levelDirectory = Path.Combine(directory, level);
            if (!Directory.Exists(levelDirectory))
            {
                continue;
            }

            foreach (var path in Directory.GetFiles(levelDirectory, "*.json").Order(StringComparer.Ordinal))
            {
                yield return (level, path);
            }
        }
    }

    public static async Task<JsonDocument?> ParseAsync(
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

    /// <summary>Checks a document against the schema; adds readable problems and returns false if it fails.</summary>
    public static bool Validate(JsonSchema schema, JsonDocument document, string file, string schemaName, List<ImportProblem> problems)
    {
        var result = schema.Evaluate(document.RootElement, new EvaluationOptions { OutputFormat = OutputFormat.List });
        if (result.IsValid)
        {
            return true;
        }

        problems.AddRange(SchemaErrors(file, result, schemaName));
        return false;
    }

    public static string Hash(string json) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(json)));

    private static IEnumerable<ImportProblem> SchemaErrors(string file, EvaluationResults result, string schemaName)
    {
        // "if" branches that do not match are not failures, so they are left out too.
        var details = (result.Details ?? [])
            .Where(d => d.Errors is { Count: > 0 } && !d.EvaluationPath.ToString().Contains("/if", StringComparison.Ordinal))
            .ToList();
        var reported = false;
        foreach (var detail in details.Take(20))
        {
            foreach (var (keyword, message) in detail.Errors!)
            {
                if (!SummaryKeywords.Contains(keyword))
                {
                    reported = true;
                    yield return new ImportProblem(file, detail.InstanceLocation.ToString(), message);
                }
            }
        }

        if (!reported)
        {
            yield return new ImportProblem(file, "", $"Does not match the {schemaName} schema.");
        }
    }
}
