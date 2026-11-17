using DeutschShikhi.Common;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Wolverine;
using Testcontainers.PostgreSql;

namespace DeutschShikhi.Identity.Tests;

/// <summary>
/// Runs the real Identity API against a throwaway PostgreSQL container (needs Docker).
/// The app applies its migrations on startup because tests run in the Development environment.
/// </summary>
public sealed class IdentityApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly PostgreSqlContainer database = new PostgreSqlBuilder("postgres:17-alpine").Build();

    public Task InitializeAsync() => database.StartAsync();

    async Task IAsyncLifetime.DisposeAsync()
    {
        await database.DisposeAsync();
        await DisposeAsync();
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.UseSetting(
            "ConnectionStrings:" + ServiceNames.Database(ServiceNames.Identity),
            database.GetConnectionString());

        // No RabbitMQ in tests: Wolverine still stores and tracks outgoing messages, but does not send them.
        builder.UseSetting("ConnectionStrings:messaging", "amqp://guest:guest@localhost:5672");
        builder.ConfigureTestServices(services => services.DisableAllExternalWolverineTransports());
    }

    /// <summary>A client that leaves cookies alone, so tests can send exactly the cookie they mean to.</summary>
    public HttpClient CreateApiClient() => CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false });
}
