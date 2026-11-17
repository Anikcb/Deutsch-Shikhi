using System.Net.Http.Headers;
using System.Security.Cryptography;
using DeutschShikhi.Common;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;
using Testcontainers.PostgreSql;

namespace DeutschShikhi.Learning.Tests;

/// <summary>
/// The real Learning API on a throwaway PostgreSQL (needs Docker). Instead of fetching Identity's
/// keys it trusts a test key, and <see cref="ClientFor"/> signs tokens with it.
/// </summary>
public sealed class LearningApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private static readonly RsaSecurityKey SigningKey = new(RSA.Create(2048)) { KeyId = "test-key" };
    private readonly PostgreSqlContainer database = new PostgreSqlBuilder("postgres:17-alpine").Build();

    public Task InitializeAsync() => database.StartAsync();

    async Task IAsyncLifetime.DisposeAsync()
    {
        await DisposeAsync();
        await database.DisposeAsync();
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.UseSetting("ConnectionStrings:" + ServiceNames.Database(ServiceNames.Learning), database.GetConnectionString());
        builder.ConfigureTestServices(services =>
            services.PostConfigure<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme, options =>
            {
                // Never contact Identity: a fixed configuration and the test signing key.
                var configuration = new OpenIdConnectConfiguration { Issuer = "deutsch-shikhi-identity" };
                options.Configuration = configuration;
                options.ConfigurationManager = new StaticConfigurationManager<OpenIdConnectConfiguration>(configuration);
                options.TokenValidationParameters.IssuerSigningKey = SigningKey;
            }));
    }

    /// <summary>A client signed in as <paramref name="userId"/>, with a token like Identity issues.</summary>
    public HttpClient ClientFor(Guid userId, string issuer = "deutsch-shikhi-identity")
    {
        var token = new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Issuer = issuer,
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
