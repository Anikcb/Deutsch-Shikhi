using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text.Json;
using DeutschShikhi.Assessment.Api.Schreiben;
using DeutschShikhi.Common;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;
using Testcontainers.PostgreSql;

namespace DeutschShikhi.Assessment.Tests;

/// <summary>
/// The real Assessment API on a throwaway PostgreSQL (needs Docker), with the project's real writing
/// tasks, a fake feedback model and the background worker switched off: tests run the worker's
/// step themselves with <see cref="ProcessNextAsync"/>.
/// </summary>
public sealed class AssessmentApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private static readonly RsaSecurityKey SigningKey = new(RSA.Create(2048)) { KeyId = "test-key" };
    private readonly PostgreSqlContainer database = new PostgreSqlBuilder("postgres:17-alpine").Build();

    public FakeFeedbackModel Model { get; } = new();

    /// <summary>ml/schreiben-feedback/tasks in this repository.</summary>
    public static string TasksDirectory
    {
        get
        {
            var dir = new DirectoryInfo(AppContext.BaseDirectory);
            while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "ml", "schreiben-feedback", "tasks")))
            {
                dir = dir.Parent;
            }

            return Path.Combine(dir?.FullName ?? throw new DirectoryNotFoundException("repository root"), "ml", "schreiben-feedback", "tasks");
        }
    }

    public Task InitializeAsync() => database.StartAsync();

    async Task IAsyncLifetime.DisposeAsync()
    {
        await DisposeAsync();
        await database.DisposeAsync();
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.UseSetting("ConnectionStrings:" + ServiceNames.Database(ServiceNames.Assessment), database.GetConnectionString());
        builder.UseSetting("Schreiben:TasksDirectory", TasksDirectory);
        builder.UseSetting("Schreiben:RunWorker", "false");
        builder.UseSetting("Schreiben:DailyLimit", "3");
        builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<IFeedbackModel>();
            services.AddSingleton<IFeedbackModel>(Model);
            services.PostConfigure<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme, options =>
            {
                var configuration = new OpenIdConnectConfiguration { Issuer = "deutsch-shikhi-identity" };
                options.Configuration = configuration;
                options.ConfigurationManager = new StaticConfigurationManager<OpenIdConnectConfiguration>(configuration);
                options.TokenValidationParameters.IssuerSigningKey = SigningKey;
            });
        });
    }

    /// <summary>Runs one step of the feedback worker; false if nothing was waiting.</summary>
    public async Task<bool> ProcessNextAsync()
    {
        await using var scope = Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<FeedbackProcessor>().ProcessNextAsync(CancellationToken.None);
    }

    public HttpClient ClientFor(Guid userId)
    {
        var token = new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Issuer = "deutsch-shikhi-identity",
            Audience = "deutsch-shikhi",
            Expires = DateTime.UtcNow.AddMinutes(15),
            Claims = new Dictionary<string, object> { ["sub"] = userId.ToString(), ["name"] = "Test Learner" },
            SigningCredentials = new SigningCredentials(SigningKey, SecurityAlgorithms.RsaSha256),
        });

        var client = CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }
}

/// <summary>Answers with whatever <see cref="Next"/> returns, and records what it was asked.</summary>
public sealed class FakeFeedbackModel : IFeedbackModel
{
    public Func<JsonElement, string, ModelResult> Next { get; set; } = (_, _) => Good;

    public List<(string TaskId, string Answer)> Calls { get; } = [];

    public static ModelResult Good { get; } = new(
        JsonDocument.Parse("""{"version": 1, "points": ["covered"], "correctedText": "Hallo!"}""").RootElement,
        ["no-change"],
        []);

    public Task<ModelResult> GetFeedbackAsync(JsonElement task, string answer, CancellationToken cancellationToken)
    {
        lock (Calls)
        {
            Calls.Add((task.GetProperty("id").GetString()!, answer));
        }

        return Task.FromResult(Next(task, answer));
    }
}
