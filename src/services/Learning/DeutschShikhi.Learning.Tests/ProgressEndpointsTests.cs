using System.Net;
using System.Net.Http.Json;
using DeutschShikhi.Learning.Api.Data;
using DeutschShikhi.Learning.Api.Progress;
using Microsoft.Extensions.DependencyInjection;

namespace DeutschShikhi.Learning.Tests;

public sealed class ProgressEndpointsTests(LearningApiFactory factory) : IClassFixture<LearningApiFactory>
{
    private const long Day = 86_400_000;
    private static long Now => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

    private static ReviewRequest Review(string word, string grade, int reps, int interval = 1, string level = "A1") =>
        new(level, word, "noun", null, grade, new CardState(Now + interval * Day, interval, reps));

    private static async Task<T> Read<T>(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<T>())!;
    }

    [Fact]
    public async Task Progress_needs_a_signed_in_learner()
    {
        using var anonymous = factory.CreateClient();
        using var wrongIssuer = factory.ClientFor(Guid.NewGuid(), issuer: "someone-else");

        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync(new Uri("/api/learning/progress", UriKind.Relative))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await wrongIssuer.GetAsync(new Uri("/api/learning/progress", UriKind.Relative))).StatusCode);
    }

    [Fact]
    public async Task A_review_is_stored_and_returned_with_the_progress()
    {
        using var client = factory.ClientFor(Guid.NewGuid());
        var vocabularyId = Guid.NewGuid();

        var stored = await Read<CardDto>(await client.PostAsJsonAsync("/api/learning/reviews",
            Review("Haus", "good", reps: 1) with { VocabularyId = vocabularyId }));
        var progress = await Read<List<CardDto>>(await client.GetAsync(new Uri("/api/learning/progress", UriKind.Relative)));

        var card = Assert.Single(progress);
        Assert.Equal(stored, card);
        Assert.Equal(("A1", "Haus", "noun", vocabularyId), (card.Level, card.Word, card.PartOfSpeech, card.VocabularyId));
        Assert.Equal((1, 1), (card.State.Interval, card.State.Reps));
    }

    [Fact]
    public async Task Learners_only_see_their_own_progress()
    {
        using var rahim = factory.ClientFor(Guid.NewGuid());
        using var nusrat = factory.ClientFor(Guid.NewGuid());

        await rahim.PostAsJsonAsync("/api/learning/reviews", Review("Brot", "easy", reps: 1, interval: 4));

        Assert.Empty(await Read<List<CardDto>>(await nusrat.GetAsync(new Uri("/api/learning/progress", UriKind.Relative))));
    }

    [Fact]
    public async Task A_stale_device_does_not_undo_progress_from_another()
    {
        using var client = factory.ClientFor(Guid.NewGuid());
        await client.PostAsJsonAsync("/api/learning/reviews", Review("Tisch", "good", reps: 3, interval: 6));

        // The other device only knew the card at reps 1 and graded it again.
        var result = await Read<CardDto>(await client.PostAsJsonAsync("/api/learning/reviews",
            Review("Tisch", "again", reps: 2, interval: 0)));

        Assert.Equal((3, 6), (result.State.Reps, result.State.Interval));
    }

    [Fact]
    public async Task Importing_device_progress_keeps_the_most_reviewed_state()
    {
        using var client = factory.ClientFor(Guid.NewGuid());
        await client.PostAsJsonAsync("/api/learning/reviews", Review("Stuhl", "good", reps: 2, interval: 3));
        await client.PostAsJsonAsync("/api/learning/reviews", Review("Lampe", "good", reps: 5, interval: 20));

        var result = await Read<ImportResult>(await client.PostAsJsonAsync("/api/learning/progress/import", new ImportRequest(
        [
            new ImportCard("A1", "Stuhl", "noun", null, new CardState(Now + 8 * Day, 8, 3)),  // newer than the account
            new ImportCard("A1", "Lampe", "noun", null, new CardState(Now + Day, 1, 2)),      // older than the account
            new ImportCard("A2", "Gleis", "noun", null, new CardState(Now, 0, 1)),            // only on the device
        ])));
        var cards = (await Read<List<CardDto>>(await client.GetAsync(new Uri("/api/learning/progress", UriKind.Relative))))
            .ToDictionary(c => c.Word);

        Assert.Equal(new ImportResult(Added: 1, Updated: 1, Kept: 1), result);
        Assert.Equal(3, cards["Stuhl"].State.Reps);
        Assert.Equal(5, cards["Lampe"].State.Reps);
        Assert.Equal("A2", cards["Gleis"].Level);
    }

    [Theory]
    [InlineData("A1", "perfect")]
    [InlineData("Z9", "good")]
    public async Task Invalid_reviews_are_rejected(string level, string grade)
    {
        using var client = factory.ClientFor(Guid.NewGuid());

        var response = await client.PostAsJsonAsync("/api/learning/reviews", Review("Haus", grade, reps: 1, level: level));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task The_dashboard_counts_due_cards_reviews_and_the_streak()
    {
        var userId = Guid.NewGuid();
        using var client = factory.ClientFor(userId);
        await client.PostAsJsonAsync("/api/learning/reviews", Review("Haus", "again", reps: 1, interval: 0) with
        {
            State = new CardState(Now - 1000, 0, 1),
        });
        await client.PostAsJsonAsync("/api/learning/reviews", Review("Gleis", "good", reps: 1, interval: 1, level: "A2"));

        // Reviews on the two days before today make a three-day streak.
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<LearningDbContext>();
            foreach (var daysAgo in new[] { 1, 2 })
            {
                db.Reviews.Add(new ReviewLog
                {
                    UserId = userId, Level = "A1", Word = "Haus", PartOfSpeech = "noun", Grade = "good",
                    ReviewedAt = DateTimeOffset.UtcNow.AddDays(-daysAgo),
                });
            }

            await db.SaveChangesAsync();
        }

        var dashboard = await Read<Dashboard>(await client.GetAsync(new Uri("/api/learning/dashboard?utcOffsetMinutes=360", UriKind.Relative)));

        Assert.Equal((2, 1, 1), (dashboard.CardsStudied, dashboard.DueNow, dashboard.Learned));
        Assert.Equal(2, dashboard.ReviewsToday);
        Assert.Equal(3, dashboard.StreakDays);
        Assert.Equal(7, dashboard.LastSevenDays.Count);
        Assert.Equal([1, 1, 2], dashboard.LastSevenDays.TakeLast(3).Select(d => d.Reviews));
        Assert.Equal(["A1", "A2"], dashboard.Levels.Select(l => l.Level));
    }

    [Fact]
    public async Task A_word_saved_for_later_is_due_but_not_studied()
    {
        using var client = factory.ClientFor(Guid.NewGuid());
        await client.PostAsJsonAsync("/api/learning/progress/import", new ImportRequest(
        [
            new ImportCard("A1", "Kaffee", "noun", null, new CardState(Now - 1000, 0, 0)),
        ]));

        var dashboard = await Read<Dashboard>(await client.GetAsync(new Uri("/api/learning/dashboard", UriKind.Relative)));

        Assert.Equal((0, 1), (dashboard.CardsStudied, dashboard.DueNow));
        Assert.Equal((0, 0), (dashboard.ReviewsToday, dashboard.StreakDays));
        Assert.Equal(0, Assert.Single(dashboard.Levels).Studied);
    }

    [Fact]
    public async Task A_new_learner_has_an_empty_dashboard()
    {
        using var client = factory.ClientFor(Guid.NewGuid());

        var dashboard = await Read<Dashboard>(await client.GetAsync(new Uri("/api/learning/dashboard", UriKind.Relative)));

        Assert.Equal((0, 0, 0), (dashboard.CardsStudied, dashboard.ReviewsToday, dashboard.StreakDays));
        Assert.All(dashboard.LastSevenDays, d => Assert.Equal(0, d.Reviews));
    }
}
