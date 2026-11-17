using DeutschShikhi.Content.Api.Data;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace DeutschShikhi.Content.Api.Vocabulary;

/// <summary>Read-only vocabulary API. Everything here is public and cached in Redis.</summary>
public static class VocabularyEndpoints
{
    private static readonly string[] Levels = ["A1", "A2", "B1", "B2", "C1", "C2"];

    public static IEndpointRouteBuilder MapVocabularyEndpoints(this IEndpointRouteBuilder app)
    {
        var content = app.MapGroup("/api/content").WithTags("Vocabulary").CacheOutput(PublicContentCachePolicy.Name);

        content.MapGet("/levels", GetLevels).WithName("GetLevels");
        content.MapGet("/levels/{code}/vocabulary", GetLevelVocabulary).WithName("GetLevelVocabulary");
        content.MapGet("/vocabulary/search", Search).WithName("SearchVocabulary");
        content.MapGet("/vocabulary/{id:guid}", GetEntry).WithName("GetVocabularyEntry");

        return app;
    }

    /// <summary>Levels that have vocabulary, each with its topics in learning order.</summary>
    private static async Task<Ok<List<LevelSummary>>> GetLevels(ContentDbContext db, CancellationToken cancellationToken)
    {
        var rows = await db.Vocabulary
            .GroupBy(e => new { e.Level, e.Topic })
            .Select(g => new { g.Key.Level, g.Key.Topic, Count = g.Count(), First = g.Min(e => e.SortOrder) })
            .ToListAsync(cancellationToken);

        var levels = rows
            .GroupBy(r => r.Level)
            .OrderBy(g => Array.IndexOf(Levels, g.Key))
            .Select(g => new LevelSummary(
                g.Key,
                g.Sum(r => r.Count),
                [.. g.OrderBy(r => r.First).Select(r => new TopicSummary(r.Topic, r.Count))]))
            .ToList();

        return TypedResults.Ok(levels);
    }

    /// <summary>All entries of a level in learning order, optionally for one topic or part of speech.</summary>
    private static async Task<Results<Ok<List<VocabularyDto>>, NotFound>> GetLevelVocabulary(
        string code,
        string? topic,
        string? partOfSpeech,
        ContentDbContext db,
        CancellationToken cancellationToken)
    {
        var level = code.ToUpperInvariant();
        if (!Levels.Contains(level))
        {
            return TypedResults.NotFound();
        }

        var query = db.Vocabulary.AsNoTracking().Where(e => e.Level == level);
        if (!string.IsNullOrWhiteSpace(topic))
        {
            query = query.Where(e => e.Topic == topic);
        }

        if (!string.IsNullOrWhiteSpace(partOfSpeech))
        {
            query = query.Where(e => e.PartOfSpeech == partOfSpeech);
        }

        var entries = await query.OrderBy(e => e.SortOrder).ToListAsync(cancellationToken);
        return TypedResults.Ok(entries.Select(VocabularyDto.From).ToList());
    }

    private static async Task<Results<Ok<VocabularyDto>, NotFound>> GetEntry(
        Guid id, ContentDbContext db, CancellationToken cancellationToken)
    {
        var entry = await db.Vocabulary.AsNoTracking().FirstOrDefaultAsync(e => e.Id == id, cancellationToken);
        return entry is null ? TypedResults.NotFound() : TypedResults.Ok(VocabularyDto.From(entry));
    }

    /// <summary>
    /// Finds words by German word, English or Bengali meaning across all levels.
    /// Exact matches come first, then words starting with the query, then the rest.
    /// </summary>
    private static async Task<Results<Ok<List<VocabularyDto>>, ValidationProblem>> Search(
        string? q, int? limit, ContentDbContext db, CancellationToken cancellationToken)
    {
        var text = q?.Trim() ?? string.Empty;
        if (text.Length is 0 or > 100)
        {
            return TypedResults.ValidationProblem(new Dictionary<string, string[]>
            {
                ["q"] = ["Enter between 1 and 100 characters."],
            });
        }

        var take = Math.Clamp(limit ?? 20, 1, 50);
        var escaped = text.Replace("\\", "\\\\", StringComparison.Ordinal)
            .Replace("%", "\\%", StringComparison.Ordinal)
            .Replace("_", "\\_", StringComparison.Ordinal);
        var pattern = "%" + escaped + "%";
        var prefix = escaped + "%";

        var entries = await db.Vocabulary.AsNoTracking()
            .Where(e => EF.Functions.ILike(e.Word, pattern)
                || (e.MeaningEn != null && EF.Functions.ILike(e.MeaningEn, pattern))
                || e.MeaningBn.Contains(text))
            .OrderBy(e => EF.Functions.ILike(e.Word, escaped) ? 0 : EF.Functions.ILike(e.Word, prefix) ? 1 : 2)
            .ThenBy(e => e.Level)
            .ThenBy(e => e.SortOrder)
            .Take(take)
            .ToListAsync(cancellationToken);

        return TypedResults.Ok(entries.Select(VocabularyDto.From).ToList());
    }
}
