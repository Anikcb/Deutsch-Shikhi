using DeutschShikhi.Common;
using DeutschShikhi.Content.Api.Data;
using DeutschShikhi.Content.Api.Lessons;
using DeutschShikhi.Content.Api.Vocabulary;
using Microsoft.AspNetCore.OutputCaching;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection.Extensions;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.AddApiDefaults();
builder.AddNpgsqlDbContext<ContentDbContext>(ServiceNames.Database(ServiceNames.Content));

// Vocabulary and lessons are the same for every learner, so responses are cached in Redis and shared
// by all Content instances. Each import clears the cache.
builder.AddRedisOutputCache("redis");
builder.Services.AddOutputCache(options =>
    options.AddPolicy(PublicContentCachePolicy.Name, new PublicContentCachePolicy()));
builder.Services.AddResponseCompression(options => options.EnableForHttps = true);

builder.Services.TryAddSingleton(TimeProvider.System);
builder.Services.AddScoped<VocabularyImporter>();
builder.Services.AddScoped<LessonImporter>();

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    // Development only: production applies migrations and imports content as deployment steps.
    await using var scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<ContentDbContext>().Database.MigrateAsync();

    var seedDirectory = app.Configuration["Content:SeedDirectory"];
    if (!string.IsNullOrWhiteSpace(seedDirectory))
    {
        await scope.ServiceProvider.GetRequiredService<VocabularyImporter>()
            .ImportAsync(seedDirectory, CancellationToken.None);
    }

    // content-samples: grammar/, listening/, reading/, speaking/ and tests/ each hold their schema and level folders.
    var lessonsDirectory = app.Configuration["Content:LessonsDirectory"];
    if (!string.IsNullOrWhiteSpace(lessonsDirectory))
    {
        var lessons = scope.ServiceProvider.GetRequiredService<LessonImporter>();
        foreach (var kind in LessonKinds.All)
        {
            await lessons.ImportAsync(kind, Path.Combine(lessonsDirectory, kind), CancellationToken.None);
        }
    }

    if (!string.IsNullOrWhiteSpace(seedDirectory) || !string.IsNullOrWhiteSpace(lessonsDirectory))
    {
        await scope.ServiceProvider.GetRequiredService<IOutputCacheStore>()
            .EvictByTagAsync(PublicContentCachePolicy.Tag, CancellationToken.None);
    }
}

app.UseResponseCompression();
app.UseApiDefaults(ServiceNames.Content);
app.UseOutputCache();

app.MapVocabularyEndpoints();
app.MapLessonEndpoints();
app.MapDefaultEndpoints();

await app.RunAsync();
