using System.Security.Claims;
using DeutschShikhi.Common;
using DeutschShikhi.Learning.Api.Data;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace DeutschShikhi.Learning.Api.Progress;

/// <summary>
/// Review progress per signed-in learner. The learner app schedules cards itself (so reviews
/// also work offline) and sends each result here; when two states disagree, the one with more
/// reviews wins, so a stale device never undoes progress made on another.
/// </summary>
public static class ProgressEndpoints
{
    private static readonly string[] Levels = ["A1", "A2", "B1", "B2", "C1", "C2"];

    public static IEndpointRouteBuilder MapProgressEndpoints(this IEndpointRouteBuilder app)
    {
        var learning = app.MapGroup("/api/learning").WithTags("Progress").RequireAuthorization();

        learning.MapGet("/progress", GetProgress).WithName("GetProgress");
        learning.MapPost("/reviews", RecordReview).WithName("RecordReview");
        learning.MapPost("/progress/import", Import).WithName("ImportProgress");
        learning.MapGet("/dashboard", GetDashboard).WithName("GetDashboard");

        return app;
    }

    private static async Task<Ok<List<CardDto>>> GetProgress(
        ClaimsPrincipal user, LearningDbContext db, CancellationToken cancellationToken)
    {
        var userId = UserId(user);
        var cards = await db.Cards.AsNoTracking()
            .Where(c => c.UserId == userId)
            .OrderBy(c => c.DueAt)
            .ToListAsync(cancellationToken);
        return TypedResults.Ok(cards.Select(ToDto).ToList());
    }

    private static async Task<Ok<CardDto>> RecordReview(
        ReviewRequest request,
        ClaimsPrincipal user,
        LearningDbContext db,
        TimeProvider time,
        CancellationToken cancellationToken)
    {
        var userId = UserId(user);
        var now = time.GetUtcNow();
        var card = await db.Cards.FirstOrDefaultAsync(
            c => c.UserId == userId && c.Word == request.Word && c.PartOfSpeech == request.PartOfSpeech,
            cancellationToken);

        if (card is null)
        {
            card = NewCard(userId, request.Level, request.Word, request.PartOfSpeech);
            db.Cards.Add(card);
        }

        if (card.Reps <= request.State.Reps)
        {
            Apply(card, request.Level, request.VocabularyId, request.State, now);
        }

        db.Reviews.Add(new ReviewLog
        {
            UserId = userId,
            Level = request.Level,
            Word = request.Word,
            PartOfSpeech = request.PartOfSpeech,
            Grade = request.Grade,
            ReviewedAt = now,
        });
        await db.SaveChangesAsync(cancellationToken);

        return TypedResults.Ok(ToDto(card));
    }

    private static async Task<Ok<ImportResult>> Import(
        ImportRequest request,
        ClaimsPrincipal user,
        LearningDbContext db,
        TimeProvider time,
        CancellationToken cancellationToken)
    {
        var userId = UserId(user);
        var now = time.GetUtcNow();
        var existing = await db.Cards.Where(c => c.UserId == userId)
            .ToDictionaryAsync(c => (c.Word, c.PartOfSpeech), cancellationToken);
        int added = 0, updated = 0, kept = 0;

        // The same word twice in one upload: keep its most-reviewed state.
        var incoming = request.Cards
            .GroupBy(c => (c.Word, c.PartOfSpeech))
            .Select(g => g.OrderByDescending(c => c.State.Reps).ThenByDescending(c => c.State.Due).First());

        foreach (var item in incoming)
        {
            if (!existing.TryGetValue((item.Word, item.PartOfSpeech), out var card))
            {
                card = NewCard(userId, item.Level, item.Word, item.PartOfSpeech);
                Apply(card, item.Level, item.VocabularyId, item.State, now);
                db.Cards.Add(card);
                existing[(item.Word, item.PartOfSpeech)] = card;
                added++;
            }
            else if (IsNewer(item.State, card))
            {
                Apply(card, item.Level, item.VocabularyId, item.State, now);
                updated++;
            }
            else
            {
                kept++;
            }
        }

        await db.SaveChangesAsync(cancellationToken);
        return TypedResults.Ok(new ImportResult(added, updated, kept));
    }

    /// <summary>
    /// Totals for the learner's dashboard. Days are counted in the learner's time zone, given as
    /// minutes ahead of UTC (Bangladesh: 360, Germany: 60 or 120).
    /// </summary>
    private static async Task<Ok<Dashboard>> GetDashboard(
        int? utcOffsetMinutes,
        ClaimsPrincipal user,
        LearningDbContext db,
        TimeProvider time,
        CancellationToken cancellationToken)
    {
        var userId = UserId(user);
        var offset = TimeSpan.FromMinutes(Math.Clamp(utcOffsetMinutes ?? 0, -14 * 60, 14 * 60));
        var now = time.GetUtcNow();
        var today = DateOnly.FromDateTime((now + offset).UtcDateTime);
        var todayStart = new DateTimeOffset(today.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero) - offset;

        var cards = db.Cards.AsNoTracking().Where(c => c.UserId == userId);
        var perLevel = await cards
            .GroupBy(c => c.Level)
            .Select(g => new
            {
                Level = g.Key,
                Studied = g.Count(c => c.Reps > 0),
                Learned = g.Count(c => c.IntervalDays >= 1),
                DueNow = g.Count(c => c.DueAt <= now),
                DueToday = g.Count(c => c.DueAt < todayStart.AddDays(1)),
            })
            .ToListAsync(cancellationToken);

        // Reviews per local day over the last year: enough for the chart and the streak.
        var since = todayStart.AddDays(-365);
        var reviewTimes = await db.Reviews.AsNoTracking()
            .Where(r => r.UserId == userId && r.ReviewedAt >= since)
            .Select(r => r.ReviewedAt)
            .ToListAsync(cancellationToken);
        var perDay = reviewTimes
            .GroupBy(t => DateOnly.FromDateTime((t + offset).UtcDateTime))
            .ToDictionary(g => g.Key, g => g.Count());

        var lastSeven = Enumerable.Range(0, 7)
            .Select(i => today.AddDays(i - 6))
            .Select(day => new DayCount(day, perDay.GetValueOrDefault(day)))
            .ToList();

        // A streak counts back from today, or from yesterday while today has no review yet.
        var streak = 0;
        var day = perDay.ContainsKey(today) ? today : today.AddDays(-1);
        while (perDay.ContainsKey(day))
        {
            streak++;
            day = day.AddDays(-1);
        }

        return TypedResults.Ok(new Dashboard(
            CardsStudied: perLevel.Sum(l => l.Studied),
            DueNow: perLevel.Sum(l => l.DueNow),
            DueToday: perLevel.Sum(l => l.DueToday),
            Learned: perLevel.Sum(l => l.Learned),
            ReviewsToday: perDay.GetValueOrDefault(today),
            StreakDays: streak,
            LastSevenDays: lastSeven,
            Levels: [.. perLevel
                .OrderBy(l => Array.IndexOf(Levels, l.Level))
                .Select(l => new LevelProgress(l.Level, l.Studied, l.Learned))]));
    }

    private static bool IsNewer(CardState state, CardProgress card) =>
        state.Reps > card.Reps || (state.Reps == card.Reps && state.Due > card.DueAt.ToUnixTimeMilliseconds());

    private static CardProgress NewCard(Guid userId, string level, string word, string partOfSpeech) => new()
    {
        Id = Guid.CreateVersion7(),
        UserId = userId,
        Level = level,
        Word = word,
        PartOfSpeech = partOfSpeech,
    };

    private static void Apply(CardProgress card, string level, Guid? vocabularyId, CardState state, DateTimeOffset now)
    {
        card.Level = level;
        card.VocabularyId = vocabularyId ?? card.VocabularyId;
        card.DueAt = DateTimeOffset.FromUnixTimeMilliseconds(state.Due);
        card.IntervalDays = state.Interval;
        card.Reps = state.Reps;
        card.UpdatedAt = now;
    }

    private static CardDto ToDto(CardProgress card) => new(
        card.Level,
        card.Word,
        card.PartOfSpeech,
        card.VocabularyId,
        new CardState(card.DueAt.ToUnixTimeMilliseconds(), card.IntervalDays, card.Reps));

    internal static Guid UserId(ClaimsPrincipal user) =>
        Guid.Parse(user.FindFirstValue(IdentityAuthentication.UserIdClaim)
            ?? throw new InvalidOperationException("Authenticated user without a 'sub' claim."));
}
