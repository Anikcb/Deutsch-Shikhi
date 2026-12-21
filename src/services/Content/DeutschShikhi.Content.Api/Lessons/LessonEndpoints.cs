using System.Text;
using DeutschShikhi.Content.Api.Data;
using DeutschShikhi.Content.Api.Importing;
using DeutschShikhi.Content.Api.Vocabulary;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace DeutschShikhi.Content.Api.Lessons;

/// <summary>The same text in English and Bengali.</summary>
public sealed record LessonText(string En, string Bn);

/// <summary>A lesson in a level's list: enough to show it, without its content.</summary>
public sealed record LessonSummary(string Slug, string Level, LessonText Title, LessonText Summary, int Exercises);

/// <summary>
/// Read-only grammar, listening and reading lessons, speaking tasks and mock exams per level. Everything here is public and cached in
/// Redis; a lesson is served exactly as imported (see content-samples/&lt;kind&gt;/&lt;kind&gt;.schema.json).
/// </summary>
public static class LessonEndpoints
{
    public static IEndpointRouteBuilder MapLessonEndpoints(this IEndpointRouteBuilder app)
    {
        var level = app.MapGroup("/api/content/levels/{code}").WithTags("Lessons").CacheOutput(PublicContentCachePolicy.Name);

        foreach (var kind in LessonKinds.All)
        {
            var name = char.ToUpperInvariant(kind[0]) + kind[1..];
            level.MapGet($"/{kind}", (string code, ContentDbContext db, CancellationToken ct) => ListAsync(kind, code, db, ct))
                .WithName($"Get{name}Lessons");
            level.MapGet($"/{kind}/{{slug}}", (string code, string slug, ContentDbContext db, CancellationToken ct) =>
                    GetAsync(kind, code, slug, db, ct))
                .WithName($"Get{name}Lesson");
        }

        return app;
    }

    /// <summary>A level's lessons of one kind in learning order; empty while none are published.</summary>
    private static async Task<Results<Ok<List<LessonSummary>>, NotFound>> ListAsync(
        string kind, string code, ContentDbContext db, CancellationToken cancellationToken)
    {
        var level = code.ToUpperInvariant();
        if (!ImportFiles.Levels.Contains(level))
        {
            return TypedResults.NotFound();
        }

        var lessons = await db.Lessons.AsNoTracking()
            .Where(l => l.Kind == kind && l.Level == level)
            .OrderBy(l => l.SortOrder)
            .Select(l => new LessonSummary(
                l.Slug, l.Level, new LessonText(l.TitleEn, l.TitleBn), new LessonText(l.SummaryEn, l.SummaryBn), l.ExerciseCount))
            .ToListAsync(cancellationToken);

        return TypedResults.Ok(lessons);
    }

    /// <summary>One lesson of the level, as its JSON document. A lesson of another level is not found.</summary>
    private static async Task<Results<ContentHttpResult, NotFound>> GetAsync(
        string kind, string code, string slug, ContentDbContext db, CancellationToken cancellationToken)
    {
        var level = code.ToUpperInvariant();
        var body = await db.Lessons.AsNoTracking()
            .Where(l => l.Kind == kind && l.Level == level && l.Slug == slug)
            .Select(l => l.Body)
            .FirstOrDefaultAsync(cancellationToken);

        return body is null
            ? TypedResults.NotFound()
            : TypedResults.Text(body, "application/json", Encoding.UTF8);
    }
}
