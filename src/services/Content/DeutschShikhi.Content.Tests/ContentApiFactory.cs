using DeutschShikhi.Common;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Testcontainers.PostgreSql;
using Testcontainers.Redis;

namespace DeutschShikhi.Content.Tests;

/// <summary>
/// The real Content API with throwaway PostgreSQL and Redis containers (needs Docker).
/// On startup it migrates and imports the repository's content-samples (vocabulary and lessons).
/// </summary>
public class ContentApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly PostgreSqlContainer database = new PostgreSqlBuilder("postgres:17-alpine").Build();
    private readonly RedisContainer redis = new RedisBuilder("redis:7-alpine").Build();

    /// <summary>The folder imported on startup; null means no import.</summary>
    protected virtual string? SeedDirectory => Repository.VocabularyDirectory;

    /// <summary>The folder with grammar/, listening/ and reading/ imported on startup; null means no import.</summary>
    protected virtual string? LessonsDirectory => Repository.ContentDirectory;

    public Task InitializeAsync() => Task.WhenAll(database.StartAsync(), redis.StartAsync());

    async Task IAsyncLifetime.DisposeAsync()
    {
        await DisposeAsync();
        await database.DisposeAsync();
        await redis.DisposeAsync();
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.UseSetting("ConnectionStrings:" + ServiceNames.Database(ServiceNames.Content), database.GetConnectionString());
        builder.UseSetting("ConnectionStrings:redis", redis.GetConnectionString());
        builder.UseSetting("Content:SeedDirectory", SeedDirectory ?? string.Empty);
        builder.UseSetting("Content:LessonsDirectory", LessonsDirectory ?? string.Empty);
    }
}

/// <summary>A Content API that starts with an empty database, for import tests.</summary>
public sealed class EmptyContentApiFactory : ContentApiFactory
{
    protected override string? SeedDirectory => null;

    protected override string? LessonsDirectory => null;
}

internal static class Repository
{
    public static string Root { get; } = FindRoot();

    public static string ContentDirectory => Path.Combine(Root, "content-samples");

    public static string VocabularyDirectory => Path.Combine(ContentDirectory, "vocabulary");

    private static string FindRoot()
    {
        for (var directory = new DirectoryInfo(AppContext.BaseDirectory); directory is not null; directory = directory.Parent)
        {
            if (File.Exists(Path.Combine(directory.FullName, "DeutschShikhi.slnx")))
            {
                return directory.FullName;
            }
        }

        throw new InvalidOperationException("Repository root (DeutschShikhi.slnx) not found.");
    }
}
