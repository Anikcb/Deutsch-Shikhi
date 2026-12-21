using System.Security.Claims;
using System.Text.Json;
using DeutschShikhi.Common;
using DeutschShikhi.Learning.Api.Data;
using DeutschShikhi.Learning.Api.Progress;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace DeutschShikhi.Learning.Api.Sync;

/// <summary>
/// Keeps the mistake notebook, lesson results and daily plan the same on all of a learner's
/// devices. The app merges (it knows what the items mean); the service makes sure that no device
/// replaces something it has not seen.
/// </summary>
public static class SyncEndpoints
{
    public static IEndpointRouteBuilder MapSyncEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/learning/sync", Sync).WithName("Sync").WithTags("Sync").RequireAuthorization();
        return app;
    }

    private static async Task<Results<Ok<SyncResponse>, ValidationProblem>> Sync(
        SyncRequest request,
        ClaimsPrincipal user,
        LearningDbContext db,
        TimeProvider time,
        CancellationToken cancellationToken)
    {
        if (request.Changes.Any(c => c.Data.ValueKind != JsonValueKind.Object || c.Data.GetRawText().Length > SyncLimits.DataLength))
        {
            return TypedResults.ValidationProblem(new Dictionary<string, string[]>
            {
                ["changes"] = [$"Data must be an object of at most {SyncLimits.DataLength} characters."],
            });
        }

        var userId = ProgressEndpoints.UserId(user);
        if (request.Changes.Count > 0)
        {
            // The connection retries on failure, so the whole transaction has to be repeatable.
            await db.Database.CreateExecutionStrategy().ExecuteAsync(
                token => Save(request.Changes, userId, db, time, token), cancellationToken);
        }

        var items = await db.SyncItems.AsNoTracking()
            .Where(i => i.UserId == userId && i.Version > request.Since)
            .OrderBy(i => i.Version)
            .ToListAsync(cancellationToken);
        return TypedResults.Ok(new SyncResponse(
            items.Count > 0 ? items[^1].Version : request.Since,
            [.. items.Select(i => new SyncItem(i.Kind, i.Key, i.Version, JsonSerializer.Deserialize<JsonElement>(i.Data)))]));
    }

    private static async Task Save(
        IReadOnlyList<SyncChange> changes, Guid userId, LearningDbContext db, TimeProvider time, CancellationToken cancellationToken)
    {
        db.ChangeTracker.Clear();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);

        // Taking the next version locks the learner's row until the commit. Their devices save one
        // after the other, so a device that has seen version 7 has also seen everything before it.
        var version = (await db.Database.SqlQuery<long>($"""
            INSERT INTO sync_version ("UserId", "Version") VALUES ({userId}, 1)
            ON CONFLICT ("UserId") DO UPDATE SET "Version" = sync_version."Version" + 1
            RETURNING "Version"
            """).ToListAsync(cancellationToken)).Single();

        var keys = changes.Select(c => c.Key).Distinct().ToList();
        var existing = await db.SyncItems
            .Where(i => i.UserId == userId && keys.Contains(i.Key))
            .ToDictionaryAsync(i => (i.Kind, i.Key), cancellationToken);

        foreach (var change in changes.GroupBy(c => (c.Kind, c.Key)).Select(g => g.Last()))
        {
            var item = existing.GetValueOrDefault((change.Kind, change.Key));
            if ((item?.Version ?? 0) != change.Base)
            {
                continue;
            }

            if (item is null)
            {
                item = new StoredSyncItem { UserId = userId, Kind = change.Kind, Key = change.Key, Data = "" };
                db.SyncItems.Add(item);
            }

            item.Version = version;
            item.Data = change.Data.GetRawText();
            item.UpdatedAt = time.GetUtcNow();
        }

        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }
}
