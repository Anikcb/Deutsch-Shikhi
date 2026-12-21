using DeutschShikhi.Common;
using DeutschShikhi.Learning.Api.Data;
using DeutschShikhi.Learning.Api.Progress;
using DeutschShikhi.Learning.Api.Sync;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection.Extensions;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.AddApiDefaults();
builder.AddNpgsqlDbContext<LearningDbContext>(ServiceNames.Database(ServiceNames.Learning));
builder.AddIdentityAuthentication();

builder.Services.AddValidation();
builder.Services.TryAddSingleton(TimeProvider.System);

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    // Development only: production applies migrations as a deployment step.
    await using var scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<LearningDbContext>().Database.MigrateAsync();
}

app.UseApiDefaults(ServiceNames.Learning);
app.UseAuthentication();
app.UseAuthorization();

app.MapProgressEndpoints();
app.MapSyncEndpoints();
app.MapDefaultEndpoints();

await app.RunAsync();
