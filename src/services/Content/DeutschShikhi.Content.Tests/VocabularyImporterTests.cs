using System.Text.Json.Nodes;
using DeutschShikhi.Content.Api.Data;
using DeutschShikhi.Content.Api.Importing;
using DeutschShikhi.Content.Api.Vocabulary;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace DeutschShikhi.Content.Tests;

/// <summary>Import behaviour on a database of its own. The tests run in order and build on each other.</summary>
[TestCaseOrderer("DeutschShikhi.Content.Tests.ByName", "DeutschShikhi.Content.Tests")]
public sealed class VocabularyImporterTests(EmptyContentApiFactory factory) : IClassFixture<EmptyContentApiFactory>, IDisposable
{
    private readonly string workDirectory = Directory.CreateTempSubdirectory("ds-vocabulary-").FullName;

    private async Task<ImportReport> ImportAsync(string directory)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<VocabularyImporter>().ImportAsync(directory, CancellationToken.None);
    }

    private async Task<Dictionary<string, Guid>> IdsAsync()
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<ContentDbContext>();
        return await db.Vocabulary.ToDictionaryAsync(e => e.Word + "|" + e.PartOfSpeech, e => e.Id);
    }

    /// <summary>A copy of the A1 vocabulary with a schema, in a temp folder the test may change.</summary>
    private string CopyOfA1()
    {
        var target = Path.Combine(workDirectory, Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(Path.Combine(target, "A1"));
        File.Copy(Path.Combine(Repository.VocabularyDirectory, VocabularyImporter.SchemaFileName),
            Path.Combine(target, VocabularyImporter.SchemaFileName));
        foreach (var file in Directory.GetFiles(Path.Combine(Repository.VocabularyDirectory, "A1")))
        {
            File.Copy(file, Path.Combine(target, "A1", Path.GetFileName(file)));
        }

        return target;
    }

    /// <summary>Changes the A1 topic file whose name ends with <paramref name="topic"/>, e.g. "zahlen".</summary>
    private static void Edit(string directory, string topic, Action<JsonArray> change)
    {
        var path = Directory.GetFiles(Path.Combine(directory, "A1"), $"*{topic}.json").Single();
        var entries = JsonNode.Parse(File.ReadAllText(path))!.AsArray();
        change(entries);
        File.WriteAllText(path, entries.ToJsonString());
    }

    [Fact]
    public async Task A_first_import_adds_everything_and_a_second_changes_nothing()
    {
        var directory = CopyOfA1();

        var first = await ImportAsync(directory);
        var idsBefore = await IdsAsync();
        var second = await ImportAsync(directory);

        Assert.True(first.Succeeded);
        Assert.True(first.Added > 1000);
        Assert.Equal((0, 0, 0, first.Added), (second.Added, second.Updated, second.Removed, second.Unchanged));
        Assert.Equal(idsBefore, await IdsAsync());
    }

    [Fact]
    public async Task B_changed_entries_keep_their_ids_and_removed_entries_are_deleted()
    {
        var directory = CopyOfA1();
        await ImportAsync(directory);
        var idsBefore = await IdsAsync();
        // Change a word in one file and remove the last word of the last file, so no other
        // entry moves position (a moved entry counts as updated too).
        var lastTopic = Path.GetFileNameWithoutExtension(
            Directory.GetFiles(Path.Combine(directory, "A1"), "*.json").Order(StringComparer.Ordinal).Last());
        Edit(directory, "zahlen", entries => entries[0]!["meanings"]!["en"] = "one (changed)");
        Edit(directory, lastTopic, entries => entries.RemoveAt(entries.Count - 1));

        var report = await ImportAsync(directory);
        var idsAfter = await IdsAsync();

        Assert.Equal((0, 1, 1), (report.Added, report.Updated, report.Removed));
        Assert.Equal(idsBefore.Count - 1, idsAfter.Count);
        Assert.All(idsAfter, pair => Assert.Equal(idsBefore[pair.Key], pair.Value));
    }

    [Fact]
    public async Task C_files_that_break_the_schema_are_reported_and_nothing_is_written()
    {
        var directory = CopyOfA1();
        Edit(directory, "zahlen", entries => entries[2]!["meanings"]!.AsObject().Remove("bn"));
        var idsBefore = await IdsAsync();

        var report = await ImportAsync(directory);

        Assert.False(report.Succeeded);
        var problem = Assert.Single(report.Problems, p => p.File.EndsWith("zahlen.json", StringComparison.Ordinal));
        Assert.Contains("/2/meanings", problem.Location, StringComparison.Ordinal);
        Assert.Equal(idsBefore, await IdsAsync());
    }

    [Fact]
    public async Task D_the_same_word_twice_is_reported()
    {
        var directory = CopyOfA1();
        Edit(directory, "zahlen", entries => entries.Add(entries[0]!.DeepClone()));

        var report = await ImportAsync(directory);

        Assert.Contains(report.Problems, p => p.Message.Contains("already in", StringComparison.Ordinal));
    }

    public void Dispose() => Directory.Delete(workDirectory, recursive: true);
}

/// <summary>Runs a class's tests in name order.</summary>
public sealed class ByName : Xunit.Sdk.ITestCaseOrderer
{
    public IEnumerable<TTestCase> OrderTestCases<TTestCase>(IEnumerable<TTestCase> testCases)
        where TTestCase : Xunit.Abstractions.ITestCase =>
        testCases.OrderBy(t => t.TestMethod.Method.Name, StringComparer.Ordinal);
}
