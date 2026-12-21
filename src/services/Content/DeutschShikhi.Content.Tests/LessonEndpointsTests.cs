using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using DeutschShikhi.Content.Api.Lessons;

namespace DeutschShikhi.Content.Tests;

public sealed class LessonEndpointsTests(ContentApiFactory factory) : IClassFixture<ContentApiFactory>
{
    private readonly HttpClient client = factory.CreateClient();

    /// <summary>The lesson files of a level, in name order, parsed.</summary>
    private static List<JsonElement> Files(string kind, string level) =>
        [.. Directory.GetFiles(Path.Combine(Repository.ContentDirectory, kind, level), "*.json")
            .Order(StringComparer.Ordinal)
            .Select(path => JsonDocument.Parse(File.ReadAllText(path)).RootElement)];

    private Task<List<LessonSummary>?> ListAsync(string path) =>
        client.GetFromJsonAsync<List<LessonSummary>>(new Uri($"/api/content/levels/{path}", UriKind.Relative));

    [Theory]
    [InlineData("grammar", "A1")]
    [InlineData("grammar", "A2")]
    [InlineData("listening", "A1")]
    [InlineData("reading", "A1")]
    [InlineData("reading", "A2")]
    [InlineData("reading", "B1")]
    [InlineData("tests", "A1")]
    [InlineData("speaking", "A1")]
    public async Task A_level_lists_its_lessons_in_file_order(string kind, string level)
    {
        var files = Files(kind, level);

        var lessons = await ListAsync($"{level.ToLowerInvariant()}/{kind}");

        Assert.NotNull(lessons);
        Assert.Equal(files.Select(f => f.GetProperty("slug").GetString()), lessons.Select(l => l.Slug));
        Assert.All(lessons, l => Assert.Equal(level, l.Level));
        Assert.Equal(
            files.Select(f => f.GetProperty(LessonKinds.ExercisesProperty(kind)).GetArrayLength()),
            lessons.Select(l => l.Exercises));
        Assert.Equal(files[0].GetProperty("title").GetProperty("bn").GetString(), lessons[0].Title.Bn);
    }

    [Fact]
    public async Task A_grammar_lesson_is_served_with_its_blocks_and_exercises()
    {
        var file = Files("grammar", "A1").Single(f => f.GetProperty("slug").GetString() == "accusative");

        using var response = await client.GetAsync(new Uri("/api/content/levels/A1/grammar/accusative", UriKind.Relative));
        var lesson = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("application/json", response.Content.Headers.ContentType?.MediaType);
        Assert.Equal(file.GetProperty("blocks").GetArrayLength(), lesson.GetProperty("blocks").GetArrayLength());
        Assert.Equal(
            file.GetProperty("exercises")[0].GetProperty("prompt").GetString(),
            lesson.GetProperty("exercises")[0].GetProperty("prompt").GetString());
    }

    [Fact]
    public async Task A_listening_lesson_is_served_with_its_lines_and_speakers()
    {
        using var response = await client.GetAsync(new Uri("/api/content/levels/a1/listening/am-bahnhof", UriKind.Relative));
        var lesson = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(["mina", "info"], lesson.GetProperty("speakers").EnumerateArray().Select(s => s.GetProperty("id").GetString()));
        Assert.True(lesson.GetProperty("lines").GetArrayLength() >= 2);
    }

    [Fact]
    public async Task A_reading_lesson_is_served_with_its_text_words_and_questions()
    {
        var file = Files("reading", "A1").Single(f => f.GetProperty("slug").GetString() == "zimmer-frei");

        using var response = await client.GetAsync(new Uri("/api/content/levels/A1/reading/zimmer-frei", UriKind.Relative));
        var lesson = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("ad", lesson.GetProperty("textType").GetString());
        Assert.Equal(file.GetProperty("paragraphs").GetArrayLength(), lesson.GetProperty("paragraphs").GetArrayLength());
        Assert.Equal(file.GetProperty("words").GetArrayLength(), lesson.GetProperty("words").GetArrayLength());
        Assert.Equal(file.GetProperty("questions").GetArrayLength(), lesson.GetProperty("questions").GetArrayLength());
    }

    [Fact]
    public async Task A_mock_exam_is_served_with_its_times_parts_and_questions()
    {
        using var response = await client.GetAsync(new Uri("/api/content/levels/A1/tests/modelltest-1", UriKind.Relative));
        var exam = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(20, exam.GetProperty("minutes").GetProperty("listening").GetInt32());
        Assert.Equal(11, exam.GetProperty("parts").GetArrayLength());
        Assert.Equal(35, exam.GetProperty("questions").GetArrayLength());
    }

    [Fact]
    public void Every_skill_of_the_full_A1_exam_is_worth_15_points()
    {
        foreach (var exam in Files("tests", "A1"))
        {
            var points = exam.GetProperty("parts").EnumerateArray()
                .GroupBy(p => p.GetProperty("skill").GetString()!)
                .ToDictionary(skill => skill.Key, skill => skill
                    .SelectMany(p => p.GetProperty("tasks").EnumerateArray())
                    .Sum(task => task.TryGetProperty("checks", out var checks)
                        ? checks.EnumerateArray().Sum(c => c.GetProperty("points").GetInt32())
                        : exam.GetProperty("questions").EnumerateArray().Count(
                            q => q.GetProperty("task").GetString() == task.GetProperty("id").GetString())));

            Assert.Equal(["listening", "reading", "writing", "speaking"], points.Keys);
            Assert.All(points.Values, sum => Assert.Equal(15, sum));
        }
    }

    [Fact]
    public async Task A_speaking_set_is_served_with_its_phrases_and_cards()
    {
        using var response = await client.GetAsync(new Uri("/api/content/levels/A1/speaking/sich-vorstellen", UriKind.Relative));
        var set = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(1, set.GetProperty("part").GetInt32());
        Assert.Equal(5, set.GetProperty("phrases").GetArrayLength());
        Assert.Equal(7, set.GetProperty("cards")[0].GetProperty("cues").GetArrayLength());
    }

    [Theory]
    [InlineData("/api/content/levels/A2/grammar/accusative")] // an A1 lesson asked for under A2
    [InlineData("/api/content/levels/A1/reading/am-bahnhof")] // a listening slug under reading
    [InlineData("/api/content/levels/A1/grammar/no-such-lesson")]
    [InlineData("/api/content/levels/A1/listening/accusative")] // a grammar slug under listening
    [InlineData("/api/content/levels/X9/grammar")]
    public async Task Lessons_outside_their_level_or_kind_are_not_found(string path)
    {
        using var response = await client.GetAsync(new Uri(path, UriKind.Relative));

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task A_level_without_lessons_lists_none()
    {
        var lessons = await ListAsync("B1/grammar");

        Assert.NotNull(lessons);
        Assert.Empty(lessons);
    }
}
