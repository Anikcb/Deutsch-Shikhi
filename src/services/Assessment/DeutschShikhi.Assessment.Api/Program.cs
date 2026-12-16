using DeutschShikhi.Assessment.Api.Schreiben;
using DeutschShikhi.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Options;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.AddApiDefaults();
builder.AddNpgsqlDbContext<AssessmentDbContext>(ServiceNames.Database(ServiceNames.Assessment));
builder.AddIdentityAuthentication();

builder.Services.AddValidation();
builder.Services.TryAddSingleton(TimeProvider.System);
builder.Services.Configure<SchreibenOptions>(builder.Configuration.GetSection("Schreiben"));
builder.Services.AddSingleton<TaskCatalog>();
builder.Services.AddScoped<FeedbackProcessor>();
builder.Services.AddHostedService<FeedbackWorker>();

// The model takes up to a minute per answer, so no retries and none of the default 30-second
// resilience timeouts: one long attempt, bounded by Schreiben:ModelTimeout.
#pragma warning disable EXTEXP0001 // RemoveAllResilienceHandlers is marked experimental.
builder.Services.AddHttpClient<IFeedbackModel, HttpFeedbackModel>((services, client) =>
    {
        var options = services.GetRequiredService<IOptions<SchreibenOptions>>().Value;
        client.BaseAddress = new Uri(options.ModelAddress.TrimEnd('/') + "/");
        client.Timeout = options.ModelTimeout;
    })
    .RemoveAllResilienceHandlers();
#pragma warning restore EXTEXP0001

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    // Development only: production applies migrations as a deployment step.
    await using var scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<AssessmentDbContext>().Database.MigrateAsync();
}

app.UseApiDefaults(ServiceNames.Assessment);
app.UseAuthentication();
app.UseAuthorization();

app.MapSchreibenEndpoints();
app.MapDefaultEndpoints();

await app.RunAsync();
