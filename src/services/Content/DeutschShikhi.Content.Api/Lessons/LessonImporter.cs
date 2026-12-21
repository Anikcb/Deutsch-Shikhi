using System.Text.Json;
using System.Text.RegularExpressions;
using DeutschShikhi.Content.Api.Data;
using DeutschShikhi.Content.Api.Importing;
using Microsoft.EntityFrameworkCore;

namespace DeutschShikhi.Content.Api.Lessons;

/// <summary>The kinds of lesson the Content service serves; each has its own folder and schema.</summary>
public static class LessonKinds
{
    public const string Grammar = "grammar";
    public const string Listening = "listening";
    public const string Reading = "reading";

    /// <summary>Sprechen tasks to answer aloud, each with a model answer.</summary>
    public const string Speaking = "speaking";

    /// <summary>Mock exams.</summary>
    public const string Tests = "tests";

    public static readonly IReadOnlyList<string> All = [Grammar, Listening, Reading, Speaking, Tests];

    /// <summary>The array of exercises in a lesson of this kind.</summary>
    public static string ExercisesProperty(string kind) => kind switch
    {
        Grammar => "exercises",
        Speaking => "cards",
        _ => "questions",
    };
}

/// <summary>
/// Loads lesson files (content-samples/&lt;kind&gt;/&lt;LEVEL&gt;/NN-slug.json, one lesson per file)
/// into the database. Every file is checked against &lt;kind&gt;.schema.json and a few rules the
/// schema cannot express (answers point at an option, speakers exist); if anything is wrong
/// nothing is written. Lessons are matched by slug, so ids survive a re-import; lessons missing
/// from the files are removed.
/// </summary>
public sealed partial class LessonImporter(ContentDbContext db, TimeProvider time, ILogger<LessonImporter> logger)
{
    public static string SchemaFileName(string kind) => $"{kind}.schema.json";

    private sealed record Incoming(
        string Slug, string Level, string TitleEn, string TitleBn, string SummaryEn, string SummaryBn,
        int Exercises, string Body, int SortOrder, string Hash);

    public async Task<ImportReport> ImportAsync(string kind, string directory, CancellationToken cancellationToken)
    {
        if (!LessonKinds.All.Contains(kind))
        {
            throw new ArgumentOutOfRangeException(nameof(kind), kind, "Unknown lesson kind.");
        }

        var (incoming, problems) = await ReadAsync(kind, directory, cancellationToken);
        if (problems.Count > 0)
        {
            LogRejected(logger, kind, problems.Count);
            foreach (var problem in problems.Take(50))
            {
                LogProblem(logger, kind, problem.File, problem.Location, problem.Message);
            }

            return new ImportReport(0, 0, 0, 0, problems);
        }

        var existing = await db.Lessons.Where(l => l.Kind == kind).ToDictionaryAsync(l => l.Slug, cancellationToken);
        var now = time.GetUtcNow();
        int added = 0, updated = 0, unchanged = 0;

        foreach (var lesson in incoming)
        {
            if (existing.Remove(lesson.Slug, out var entity))
            {
                if (entity.ContentHash == lesson.Hash && entity.SortOrder == lesson.SortOrder)
                {
                    unchanged++;
                    continue;
                }

                updated++;
            }
            else
            {
                entity = new Lesson
                {
                    Id = Guid.CreateVersion7(),
                    Kind = kind,
                    Level = lesson.Level,
                    Slug = lesson.Slug,
                    TitleEn = lesson.TitleEn,
                    TitleBn = lesson.TitleBn,
                    SummaryEn = lesson.SummaryEn,
                    SummaryBn = lesson.SummaryBn,
                    Body = lesson.Body,
                    ContentHash = lesson.Hash,
                };
                db.Lessons.Add(entity);
                added++;
            }

            entity.Level = lesson.Level;
            entity.TitleEn = lesson.TitleEn;
            entity.TitleBn = lesson.TitleBn;
            entity.SummaryEn = lesson.SummaryEn;
            entity.SummaryBn = lesson.SummaryBn;
            entity.ExerciseCount = lesson.Exercises;
            entity.Body = lesson.Body;
            entity.SortOrder = lesson.SortOrder;
            entity.ContentHash = lesson.Hash;
            entity.UpdatedAt = now;
        }

        db.Lessons.RemoveRange(existing.Values);
        await db.SaveChangesAsync(cancellationToken);

        LogImported(logger, kind, added, updated, existing.Count, unchanged);
        return new ImportReport(added, updated, existing.Count, unchanged, []);
    }

    private static async Task<(List<Incoming>, List<ImportProblem>)> ReadAsync(
        string kind, string directory, CancellationToken cancellationToken)
    {
        var problems = new List<ImportProblem>();
        var lessons = new List<Incoming>();
        var schema = await ImportFiles.LoadSchemaAsync(directory, SchemaFileName(kind), problems, cancellationToken);
        if (schema is null)
        {
            return (lessons, problems);
        }

        var seen = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (level, path) in ImportFiles.LevelFiles(directory))
        {
            var name = Path.GetRelativePath(directory, path);
            using var document = await ImportFiles.ParseAsync(path, name, problems, cancellationToken);
            if (document is null || !ImportFiles.Validate(schema, document, name, kind, problems))
            {
                continue;
            }

            var root = document.RootElement;
            var slug = root.GetProperty("slug").GetString()!;
            var fileProblems = problems.Count;

            if (root.GetProperty("level").GetString() != level)
            {
                problems.Add(new ImportProblem(name, "/level", $"Level {root.GetProperty("level").GetString()} is in the {level} folder."));
            }

            if (seen.TryGetValue(slug, out var first))
            {
                problems.Add(new ImportProblem(name, "/slug", $"'{slug}' is already used by {first}."));
            }

            var exercisesProperty = LessonKinds.ExercisesProperty(kind);
            var exercises = root.GetProperty(exercisesProperty);
            var index = 0;
            foreach (var exercise in exercises.EnumerateArray())
            {
                if (exercise.TryGetProperty("answer", out var answer)
                    && answer.GetInt32() >= exercise.GetProperty("options").GetArrayLength())
                {
                    problems.Add(new ImportProblem(name, $"/{exercisesProperty}/{index}/answer", "The answer points past the last option."));
                }

                index++;
            }

            if (kind == LessonKinds.Listening)
            {
                var speakers = root.GetProperty("speakers").EnumerateArray()
                    .Select(s => s.GetProperty("id").GetString()).ToHashSet(StringComparer.Ordinal);
                var line = 0;
                foreach (var entry in root.GetProperty("lines").EnumerateArray())
                {
                    var speaker = entry.GetProperty("speaker").GetString();
                    if (!speakers.Contains(speaker))
                    {
                        problems.Add(new ImportProblem(name, $"/lines/{line}/speaker", $"Speaker '{speaker}' is not in speakers."));
                    }

                    line++;
                }
            }

            if (kind == LessonKinds.Reading)
            {
                CheckWordForms(root, name, problems);
            }

            if (kind == LessonKinds.Tests)
            {
                CheckTasks(root, name, problems);
            }

            if (problems.Count > fileProblems)
            {
                continue;
            }

            seen[slug] = name;
            // Compact JSON of the parsed document: re-formatting a file changes nothing.
            var body = JsonSerializer.Serialize(root);
            lessons.Add(new Incoming(
                slug,
                level,
                root.GetProperty("title").GetProperty("en").GetString()!,
                root.GetProperty("title").GetProperty("bn").GetString()!,
                root.GetProperty("summary").GetProperty("en").GetString()!,
                root.GetProperty("summary").GetProperty("bn").GetString()!,
                exercises.GetArrayLength(),
                body,
                lessons.Count,
                ImportFiles.Hash(body)));
        }

        return (lessons, problems);
    }

    /// <summary>
    /// A reading lesson's words are what a learner can tap, so every form must be a word of the
    /// text (ignoring case) and belong to one entry only; a typo would leave a word without help.
    /// </summary>
    private static void CheckWordForms(JsonElement root, string name, List<ImportProblem> problems)
    {
        var text = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var paragraph in root.GetProperty("paragraphs").EnumerateArray())
        {
            foreach (Match word in TextWord().Matches(paragraph.GetProperty("de").GetString()!))
            {
                text.Add(word.Value);
            }
        }

        var owner = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        var index = 0;
        foreach (var entry in root.GetProperty("words").EnumerateArray())
        {
            foreach (var form in entry.GetProperty("forms").EnumerateArray().Select(f => f.GetString()!))
            {
                if (!text.Contains(form))
                {
                    problems.Add(new ImportProblem(name, $"/words/{index}/forms", $"'{form}' is not a word of the text."));
                }
                else if (!owner.TryAdd(form, index))
                {
                    problems.Add(new ImportProblem(name, $"/words/{index}/forms", $"'{form}' is already a form of /words/{owner[form]}."));
                }
            }

            index++;
        }
    }

    /// <summary>
    /// A mock exam's questions name the recording or text they are about, so task ids must be
    /// unique and known, and a task without a question would only cost the learner time. Tasks with
    /// checks (a message, speaking) are compared with a model answer instead and have no question.
    /// </summary>
    private static void CheckTasks(JsonElement root, string name, List<ImportProblem> problems)
    {
        var withoutQuestion = new List<string>();
        var known = new HashSet<string>(StringComparer.Ordinal);
        var selfChecked = new HashSet<string>(StringComparer.Ordinal);
        var untimed = new HashSet<string>(StringComparer.Ordinal);
        var partIndex = 0;
        foreach (var part in root.GetProperty("parts").EnumerateArray())
        {
            var skill = part.GetProperty("skill").GetString()!;
            if (!root.GetProperty("minutes").TryGetProperty(skill, out _) && untimed.Add(skill))
            {
                problems.Add(new ImportProblem(name, "/minutes", $"'{skill}' has parts but no minutes."));
            }

            var taskIndex = 0;
            foreach (var task in part.GetProperty("tasks").EnumerateArray())
            {
                var id = task.GetProperty("id").GetString()!;
                if (!known.Add(id))
                {
                    problems.Add(new ImportProblem(name, $"/parts/{partIndex}/tasks/{taskIndex}/id", $"Task '{id}' is already used."));
                }
                else if (task.TryGetProperty("checks", out _))
                {
                    selfChecked.Add(id);
                }
                else
                {
                    withoutQuestion.Add(id);
                }

                taskIndex++;
            }

            partIndex++;
        }

        var index = 0;
        foreach (var task in root.GetProperty("questions").EnumerateArray().Select(q => q.GetProperty("task").GetString()!))
        {
            withoutQuestion.Remove(task);
            if (!known.Contains(task))
            {
                problems.Add(new ImportProblem(name, $"/questions/{index}/task", $"Task '{task}' is not in parts."));
            }
            else if (selfChecked.Contains(task))
            {
                problems.Add(new ImportProblem(name, $"/questions/{index}/task", $"Task '{task}' is checked by the learner, so it cannot have a question."));
            }

            index++;
        }

        problems.AddRange(withoutQuestion.Select(id => new ImportProblem(name, "/parts", $"Task '{id}' has no question.")));
    }

    /// <summary>A word as the learner app splits text: letters, with inner hyphens (S-Bahn).</summary>
    [GeneratedRegex(@"\p{L}+(?:-\p{L}+)*")]
    private static partial Regex TextWord();

    [LoggerMessage(Level = LogLevel.Warning, Message = "{Kind} import rejected: {Count} problems, nothing was written.")]
    private static partial void LogRejected(ILogger logger, string kind, int count);

    [LoggerMessage(Level = LogLevel.Error, Message = "{Kind} import: {File} {Location}: {Message}")]
    private static partial void LogProblem(ILogger logger, string kind, string file, string location, string message);

    [LoggerMessage(Level = LogLevel.Information,
        Message = "{Kind} lessons imported: {Added} added, {Updated} updated, {Removed} removed, {Unchanged} unchanged.")]
    private static partial void LogImported(ILogger logger, string kind, int added, int updated, int removed, int unchanged);
}
