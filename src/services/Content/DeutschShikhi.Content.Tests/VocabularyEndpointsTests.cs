using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using DeutschShikhi.Content.Api.Vocabulary;

namespace DeutschShikhi.Content.Tests;

public sealed class VocabularyEndpointsTests(ContentApiFactory factory) : IClassFixture<ContentApiFactory>
{
    private readonly HttpClient client = factory.CreateClient();

    private static List<JsonElement> FileEntries(string level) =>
        [.. Directory.GetFiles(Path.Combine(Repository.VocabularyDirectory, level), "*.json")
            .Order(StringComparer.Ordinal)
            .SelectMany(path => JsonDocument.Parse(File.ReadAllText(path)).RootElement.EnumerateArray())];

    private Task<List<VocabularyDto>?> LevelAsync(string query) =>
        client.GetFromJsonAsync<List<VocabularyDto>>(new Uri($"/api/content/levels/{query}", UriKind.Relative));

    [Fact]
    public async Task Levels_list_every_imported_level_with_its_topics()
    {
        var levels = await client.GetFromJsonAsync<List<LevelSummary>>(new Uri("/api/content/levels", UriKind.Relative));

        Assert.NotNull(levels);
        Assert.Equal(["A1", "A2", "B1"], levels.Select(l => l.Code));
        Assert.Equal(FileEntries("A1").Count, levels[0].Entries);
        Assert.Equal(levels[0].Entries, levels[0].Topics.Sum(t => t.Entries));
    }

    [Fact]
    public async Task Level_vocabulary_matches_the_files_in_order_and_adds_ids()
    {
        var files = FileEntries("A2");

        var entries = await LevelAsync("a2/vocabulary");

        Assert.NotNull(entries);
        Assert.Equal(files.Count, entries.Count);
        Assert.Equal(files.Select(f => f.GetProperty("word").GetString()), entries.Select(e => e.Word));
        Assert.All(entries, e => Assert.NotEqual(Guid.Empty, e.Id!.Value));
        Assert.All(entries.Where(e => e.PartOfSpeech == "noun"), e => Assert.NotNull(e.Article));
    }

    [Fact]
    public async Task Levels_start_with_greetings_like_the_numbered_topic_files()
    {
        var entries = await LevelAsync("A1/vocabulary");

        Assert.Equal(("Hallo", "Begrüßung und Kontakt"), (entries![0].Word, entries[0].Topic));
    }

    [Fact]
    public async Task Responses_leave_out_empty_fields_like_the_vocabulary_files()
    {
        var response = await client.GetStringAsync(new Uri("/api/content/levels/A1/vocabulary?partOfSpeech=phrase", UriKind.Relative));
        using var json = JsonDocument.Parse(response);
        var phrase = json.RootElement[0];

        Assert.Equal("phrase", phrase.GetProperty("partOfSpeech").GetString());
        Assert.False(phrase.TryGetProperty("article", out _));
        Assert.False(phrase.TryGetProperty("verb", out _));
        Assert.True(phrase.GetProperty("meanings").TryGetProperty("bn", out _));
    }

    [Fact]
    public async Task Topic_and_part_of_speech_filters_narrow_the_list()
    {
        var verbs = await LevelAsync("A1/vocabulary?topic=Alltag&partOfSpeech=verb");

        Assert.NotNull(verbs);
        Assert.NotEmpty(verbs);
        Assert.All(verbs, e => Assert.Equal(("Alltag", "verb"), (e.Topic, e.PartOfSpeech)));
        Assert.All(verbs, e => Assert.NotNull(e.Verb));
    }

    [Fact]
    public async Task Unknown_levels_are_not_found_and_empty_levels_return_an_empty_list()
    {
        var unknown = await client.GetAsync(new Uri("/api/content/levels/D9/vocabulary", UriKind.Relative));
        var empty = await LevelAsync("B2/vocabulary");

        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);
        Assert.Empty(empty!);
    }

    [Fact]
    public async Task An_entry_can_be_fetched_by_its_id()
    {
        var first = (await LevelAsync("A1/vocabulary"))![0];

        var entry = await client.GetFromJsonAsync<VocabularyDto>(new Uri($"/api/content/vocabulary/{first.Id}", UriKind.Relative));
        var missing = await client.GetAsync(new Uri($"/api/content/vocabulary/{Guid.NewGuid()}", UriKind.Relative));

        Assert.Equal(first.Word, entry!.Word);
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
    }

    [Theory]
    [InlineData("Bahnhof", "Bahnhof")]
    [InlineData("airport", "Flughafen")]
    [InlineData("রেলস্টেশন", "Bahnhof")]
    public async Task Search_finds_words_by_German_English_or_Bengali(string query, string expected)
    {
        var results = await client.GetFromJsonAsync<List<VocabularyDto>>(
            new Uri($"/api/content/vocabulary/search?q={Uri.EscapeDataString(query)}", UriKind.Relative));

        Assert.NotNull(results);
        Assert.Equal(expected, results[0].Word);
    }

    [Fact]
    public async Task Search_needs_a_query()
    {
        var response = await client.GetAsync(new Uri("/api/content/vocabulary/search?q=", UriKind.Relative));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Vocabulary_is_served_from_the_cache_even_for_signed_in_learners()
    {
        var request = () =>
        {
            var message = new HttpRequestMessage(HttpMethod.Get, "/api/content/levels/A1/vocabulary?topic=Zahlen");
            message.Headers.Authorization = new AuthenticationHeaderValue("Bearer", "any-token");
            return message;
        };

        using var first = await client.SendAsync(request());
        using var second = await client.SendAsync(request());

        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        Assert.NotNull(second.Headers.Age);
    }
}
