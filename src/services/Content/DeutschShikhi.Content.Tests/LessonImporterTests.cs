using System.Text.Json.Nodes;
using DeutschShikhi.Content.Api.Data;
using DeutschShikhi.Content.Api.Importing;
using DeutschShikhi.Content.Api.Lessons;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace DeutschShikhi.Content.Tests;

/// <summary>Lesson import on a database of its own. The tests run in order and build on each other.</summary>
[TestCaseOrderer("DeutschShikhi.Content.Tests.ByName", "DeutschShikhi.Content.Tests")]
public sealed class LessonImporterTests(EmptyContentApiFactory factory) : IClassFixture<EmptyContentApiFactory>, IDisposable
{
    private readonly string workDirectory = Directory.CreateTempSubdirectory("ds-lessons-").FullName;

    private async Task<ImportReport> ImportAsync(string kind, string directory)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<LessonImporter>().ImportAsync(kind, directory, CancellationToken.None);
    }

    private async Task<Dictionary<string, Guid>> IdsAsync(string kind)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<ContentDbContext>();
        return await db.Lessons.Where(l => l.Kind == kind).ToDictionaryAsync(l => l.Slug, l => l.Id);
    }

    /// <summary>A copy of one kind's schema and A1 lessons in a temp folder the test may change.</summary>
    private string CopyOf(string kind)
    {
        var source = Path.Combine(Repository.ContentDirectory, kind);
        var target = Path.Combine(workDirectory, Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(Path.Combine(target, "A1"));
        File.Copy(Path.Combine(source, LessonImporter.SchemaFileName(kind)), Path.Combine(target, LessonImporter.SchemaFileName(kind)));
        foreach (var file in Directory.GetFiles(Path.Combine(source, "A1")))
        {
            File.Copy(file, Path.Combine(target, "A1", Path.GetFileName(file)));
        }

        return target;
    }

    private static void Edit(string directory, string slug, Action<JsonObject> change)
    {
        var path = Directory.GetFiles(Path.Combine(directory, "A1"), $"*-{slug}.json").Single();
        var lesson = JsonNode.Parse(File.ReadAllText(path))!.AsObject();
        change(lesson);
        File.WriteAllText(path, lesson.ToJsonString());
    }

    [Fact]
    public async Task A_first_import_adds_every_lesson_and_a_second_changes_nothing()
    {
        var directory = CopyOf(LessonKinds.Grammar);
        var files = Directory.GetFiles(Path.Combine(directory, "A1")).Length;

        var first = await ImportAsync(LessonKinds.Grammar, directory);
        var second = await ImportAsync(LessonKinds.Grammar, directory);

        Assert.True(first.Succeeded);
        Assert.Equal(files, first.Added);
        Assert.Equal((0, 0, 0, files), (second.Added, second.Updated, second.Removed, second.Unchanged));
    }

    [Fact]
    public async Task B_a_changed_lesson_keeps_its_id_and_a_removed_one_is_deleted()
    {
        var directory = CopyOf(LessonKinds.Grammar);
        await ImportAsync(LessonKinds.Grammar, directory);
        var before = await IdsAsync(LessonKinds.Grammar);

        Edit(directory, "plural", lesson => lesson["title"]!["en"] = "Plural, rewritten");
        File.Delete(Directory.GetFiles(Path.Combine(directory, "A1"), "*-perfect-tense.json").Single());
        var report = await ImportAsync(LessonKinds.Grammar, directory);
        var after = await IdsAsync(LessonKinds.Grammar);

        Assert.Equal((1, 1), (report.Updated, report.Removed));
        Assert.Equal(before["plural"], after["plural"]);
        Assert.DoesNotContain("perfect-tense", after.Keys);
    }

    [Fact]
    public async Task C_an_answer_without_its_option_is_reported_and_nothing_is_written()
    {
        var directory = CopyOf(LessonKinds.Grammar);
        await ImportAsync(LessonKinds.Grammar, directory);
        Edit(directory, "plural", lesson =>
        {
            lesson["title"]!["en"] = "Should not be saved";
            lesson["exercises"]![0]!["answer"] = 3;
        });

        var report = await ImportAsync(LessonKinds.Grammar, directory);

        var problem = Assert.Single(report.Problems);
        Assert.Equal("/exercises/0/answer", problem.Location);
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<ContentDbContext>();
        Assert.NotEqual("Should not be saved", (await db.Lessons.SingleAsync(l => l.Slug == "plural")).TitleEn);
    }

    [Fact]
    public async Task D_schema_errors_and_unknown_speakers_are_reported()
    {
        var grammar = CopyOf(LessonKinds.Grammar);
        Edit(grammar, "plural", lesson => lesson.Remove("exercises"));
        var listening = CopyOf(LessonKinds.Listening);
        Edit(listening, "am-bahnhof", lesson => lesson["lines"]![0]!["speaker"] = "nobody");

        var grammarReport = await ImportAsync(LessonKinds.Grammar, grammar);
        var listeningReport = await ImportAsync(LessonKinds.Listening, listening);

        Assert.Contains(grammarReport.Problems, p => p.File.EndsWith("-plural.json", StringComparison.Ordinal));
        var speaker = Assert.Single(listeningReport.Problems);
        Assert.Equal("/lines/0/speaker", speaker.Location);
    }

    [Fact]
    public async Task E_a_reading_word_must_be_in_the_text_and_belong_to_one_entry()
    {
        var reading = CopyOf(LessonKinds.Reading);
        Edit(reading, "zimmer-frei", lesson =>
        {
            lesson["words"]![0]!["forms"] = new JsonArray("Zimmmer"); // typo: not in the text
            lesson["words"]![2]!["forms"] = new JsonArray("Studentinnen", "frei"); // "frei" is words/1's
        });

        var report = await ImportAsync(LessonKinds.Reading, reading);

        Assert.Equal(
            [("/words/0/forms", "'Zimmmer' is not a word of the text."), ("/words/2/forms", "'frei' is already a form of /words/1.")],
            report.Problems.Select(p => (p.Location, p.Message)));
    }

    [Fact]
    public async Task F_every_exam_question_belongs_to_a_task_and_every_task_has_a_question()
    {
        var tests = CopyOf(LessonKinds.Tests);
        Edit(tests, "modelltest-1", exam =>
        {
            exam["questions"]![0]!["task"] = "no-such-task"; // leaves "kaufhaus" without a question
            exam["parts"]![0]!["tasks"]![2]!["id"] = "im-lokal"; // used twice; "besuch" is gone
        });

        var report = await ImportAsync(LessonKinds.Tests, tests);

        Assert.Equal(
            [
                ("/parts/0/tasks/2/id", "Task 'im-lokal' is already used."),
                ("/questions/0/task", "Task 'no-such-task' is not in parts."),
                ("/questions/2/task", "Task 'besuch' is not in parts."),
                ("/parts", "Task 'kaufhaus' has no question."),
            ],
            report.Problems.Select(p => (p.Location, p.Message)));
    }

    [Fact]
    public async Task G_an_exam_recording_needs_lines_and_a_text_needs_texts()
    {
        var tests = CopyOf(LessonKinds.Tests);
        Edit(tests, "modelltest-1", exam => exam["parts"]![0]!["skill"] = "reading");

        var report = await ImportAsync(LessonKinds.Tests, tests);

        Assert.False(report.Succeeded);
        Assert.All(report.Problems, p => Assert.EndsWith("-modelltest-1.json", p.File, StringComparison.Ordinal));
    }

    [Fact]
    public async Task H_a_speaking_card_needs_cues_or_a_partner_and_a_model_answer()
    {
        var speaking = CopyOf(LessonKinds.Speaking);
        Edit(speaking, "sich-vorstellen", set => set["cards"]![0]!.AsObject().Remove("cues"));
        Edit(speaking, "essen-und-trinken", set => set["cards"]![0]!["model"] = new JsonArray());

        var report = await ImportAsync(LessonKinds.Speaking, speaking);

        Assert.False(report.Succeeded);
        Assert.Contains(report.Problems, p => p.File.EndsWith("-sich-vorstellen.json", StringComparison.Ordinal));
        Assert.Contains(report.Problems, p => p.File.EndsWith("-essen-und-trinken.json", StringComparison.Ordinal));
    }

    [Fact]
    public async Task I_an_exam_task_checked_by_the_learner_has_no_question()
    {
        var tests = CopyOf(LessonKinds.Tests);
        Edit(tests, "modelltest-1", exam => exam["questions"]![0]!["task"] = "jacke-vergessen");

        var report = await ImportAsync(LessonKinds.Tests, tests);

        Assert.Equal(
            [
                ("/questions/0/task", "Task 'jacke-vergessen' is checked by the learner, so it cannot have a question."),
                ("/parts", "Task 'kaufhaus' has no question."),
            ],
            report.Problems.Select(p => (p.Location, p.Message)));
    }

    [Fact]
    public async Task J_every_exam_skill_has_its_minutes()
    {
        var tests = CopyOf(LessonKinds.Tests);
        Edit(tests, "modelltest-1", exam => exam["minutes"]!.AsObject().Remove("speaking"));

        var report = await ImportAsync(LessonKinds.Tests, tests);

        Assert.Equal(
            [("/minutes", "'speaking' has parts but no minutes.")],
            report.Problems.Select(p => (p.Location, p.Message)));
    }

    [Fact]
    public async Task K_an_exam_message_needs_a_model_answer_and_a_gap_question_its_answers()
    {
        var tests = CopyOf(LessonKinds.Tests);
        Edit(tests, "modelltest-1", exam =>
        {
            var writing = exam["parts"]!.AsArray().Single(p => (string)p!["skill"]! == "writing" && (int)p["number"]! == 2)!;
            writing["tasks"]![0]!["model"] = new JsonArray();
        });
        Assert.False((await ImportAsync(LessonKinds.Tests, tests)).Succeeded);

        tests = CopyOf(LessonKinds.Tests);
        Edit(tests, "modelltest-1", exam =>
            exam["questions"]!.AsArray().First(q => (string)q!["type"]! == "fill")!["answers"] = new JsonArray());
        Assert.False((await ImportAsync(LessonKinds.Tests, tests)).Succeeded);
    }

    public void Dispose() => Directory.Delete(workDirectory, recursive: true);
}
