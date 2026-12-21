using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using DeutschShikhi.Learning.Api.Sync;

namespace DeutschShikhi.Learning.Tests;

public sealed class SyncEndpointsTests(LearningApiFactory factory) : IClassFixture<LearningApiFactory>
{
    private static SyncChange Change(string key, string text, long @base = 0, string kind = "mistake") =>
        new(kind, key, @base, JsonSerializer.SerializeToElement(new { text }));

    private static Task<HttpResponseMessage> Post(HttpClient client, long since, params SyncChange[] changes) =>
        client.PostAsJsonAsync("/api/learning/sync", new SyncRequest(since, changes));

    private static async Task<SyncResponse> Sync(HttpClient client, long since, params SyncChange[] changes)
    {
        using var response = await Post(client, since, changes);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<SyncResponse>())!;
    }

    private static string? Text(SyncItem item) => item.Data.GetProperty("text").GetString();

    [Fact]
    public async Task Sync_needs_a_signed_in_learner()
    {
        using var client = factory.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await Post(client, 0)).StatusCode);
    }

    [Fact]
    public async Task A_new_learner_has_nothing()
    {
        using var client = factory.ClientFor(Guid.NewGuid());

        var result = await Sync(client, 0);

        Assert.Equal(0, result.Version);
        Assert.Empty(result.Items);
    }

    [Fact]
    public async Task Another_device_gets_what_was_saved_and_later_only_what_is_new()
    {
        var userId = Guid.NewGuid();
        using var phone = factory.ClientFor(userId);
        using var laptop = factory.ClientFor(userId);

        await Sync(phone, 0, Change("a", "one"), Change("b", "two"));
        var first = await Sync(laptop, 0);
        await Sync(phone, 0, Change("c", "three", kind: "lesson"));
        var second = await Sync(laptop, first.Version);

        Assert.Equal(["a", "b"], first.Items.Select(i => i.Key).Order());
        var added = Assert.Single(second.Items);
        Assert.Equal(("lesson", "c", "three"), (added.Kind, added.Key, Text(added)));
        Assert.True(second.Version > first.Version);
        Assert.Empty((await Sync(laptop, second.Version)).Items);
    }

    [Fact]
    public async Task A_change_based_on_an_old_version_is_refused_and_the_current_one_returned()
    {
        var userId = Guid.NewGuid();
        using var phone = factory.ClientFor(userId);
        using var laptop = factory.ClientFor(userId);
        var start = await Sync(phone, 0, Change("a", "start"));
        var known = start.Items.Single().Version;

        await Sync(phone, start.Version, Change("a", "phone", known));
        var refused = await Sync(laptop, start.Version, Change("a", "laptop", known));

        var current = Assert.Single(refused.Items);
        Assert.Equal("phone", Text(current));

        // Knowing the current version, the laptop may replace it.
        var accepted = await Sync(laptop, refused.Version, Change("a", "both", current.Version));
        Assert.Equal("both", Text(Assert.Single(accepted.Items)));
    }

    [Fact]
    public async Task A_new_item_does_not_replace_one_the_device_did_not_know()
    {
        using var client = factory.ClientFor(Guid.NewGuid());
        await Sync(client, 0, Change("a", "first"));

        var result = await Sync(client, 0, Change("a", "second"));

        Assert.Equal("first", Text(Assert.Single(result.Items)));
    }

    [Fact]
    public async Task Devices_that_save_at_the_same_time_lose_nothing()
    {
        var userId = Guid.NewGuid();
        using var client = factory.ClientFor(userId);

        var results = await Task.WhenAll(Enumerable.Range(0, 12)
            .Select(i => Sync(client, 0, Change($"own-{i}", "x"), Change("shared", $"{i}"))));
        var all = await Sync(client, 0);

        Assert.Equal(13, all.Items.Count);
        Assert.Equal(12, results.Select(r => r.Items.Single(i => i.Key.StartsWith("own", StringComparison.Ordinal) && i.Version == r.Version).Key).Distinct().Count());
        // One device won the shared item, and everyone was told who.
        Assert.Single(results.Select(r => Text(r.Items.Single(i => i.Key == "shared"))).Distinct());
    }

    [Fact]
    public async Task Learners_only_see_their_own_items()
    {
        using var rahim = factory.ClientFor(Guid.NewGuid());
        using var nusrat = factory.ClientFor(Guid.NewGuid());
        await Sync(rahim, 0, Change("a", "mine"));

        Assert.Empty((await Sync(nusrat, 0)).Items);
        Assert.Equal("hers", Text(Assert.Single((await Sync(nusrat, 0, Change("a", "hers"))).Items)));
        Assert.Equal("mine", Text(Assert.Single((await Sync(rahim, 0)).Items)));
    }

    [Fact]
    public async Task German_and_Bengali_text_comes_back_unchanged()
    {
        using var client = factory.ClientFor(Guid.NewGuid());
        const string Text = "Tschüß, \"Straße\" · ভুলের খাতা 🙂";

        var result = await Sync(client, 0, Change("grammar|A1|___ schön?", Text));

        Assert.Equal(Text, SyncEndpointsTests.Text(Assert.Single(result.Items)));
    }

    [Fact]
    public async Task Invalid_items_are_rejected()
    {
        using var client = factory.ClientFor(Guid.NewGuid());

        SyncChange[] invalid =
        [
            Change("a", "x", kind: "password"),
            Change("", "x"),
            Change(new string('k', SyncLimits.KeyLength + 1), "x"),
            Change("a", new string('x', SyncLimits.DataLength)),
            new("mistake", "a", 0, JsonSerializer.SerializeToElement("not an object")),
        ];
        foreach (var change in invalid)
        {
            Assert.Equal(HttpStatusCode.BadRequest, (await Post(client, 0, change)).StatusCode);
        }

        var many = Enumerable.Range(0, SyncLimits.Changes + 1).Select(i => Change($"{i}", "x")).ToArray();
        Assert.Equal(HttpStatusCode.BadRequest, (await Post(client, 0, many)).StatusCode);
        Assert.Empty((await Sync(client, 0)).Items);
    }
}
