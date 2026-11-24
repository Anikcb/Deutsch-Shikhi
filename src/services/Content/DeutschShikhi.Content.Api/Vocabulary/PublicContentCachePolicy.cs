using Microsoft.AspNetCore.OutputCaching;

namespace DeutschShikhi.Content.Api.Vocabulary;

/// <summary>
/// Caches successful GET responses in Redis for every learner. Unlike the default policy it
/// also caches requests that carry an Authorization header: the learner app sends its token
/// on every API call, but vocabulary and lessons are the same for everyone. The cache is cleared by tag
/// after each import.
/// </summary>
internal sealed class PublicContentCachePolicy : IOutputCachePolicy
{
    public const string Name = "public-content";
    public const string Tag = "content";

    ValueTask IOutputCachePolicy.CacheRequestAsync(OutputCacheContext context, CancellationToken cancellationToken)
    {
        var method = context.HttpContext.Request.Method;
        var cacheable = HttpMethods.IsGet(method) || HttpMethods.IsHead(method);
        context.EnableOutputCaching = true;
        context.AllowCacheLookup = cacheable;
        context.AllowCacheStorage = cacheable;
        context.AllowLocking = true;
        context.CacheVaryByRules.QueryKeys = "*";
        context.ResponseExpirationTimeSpan = TimeSpan.FromHours(6);
        context.Tags.Add(Tag);
        return ValueTask.CompletedTask;
    }

    ValueTask IOutputCachePolicy.ServeFromCacheAsync(OutputCacheContext context, CancellationToken cancellationToken) =>
        ValueTask.CompletedTask;

    ValueTask IOutputCachePolicy.ServeResponseAsync(OutputCacheContext context, CancellationToken cancellationToken)
    {
        var response = context.HttpContext.Response;
        if (response.StatusCode != StatusCodes.Status200OK || response.Headers.SetCookie.Count > 0)
        {
            context.AllowCacheStorage = false;
        }

        return ValueTask.CompletedTask;
    }
}
