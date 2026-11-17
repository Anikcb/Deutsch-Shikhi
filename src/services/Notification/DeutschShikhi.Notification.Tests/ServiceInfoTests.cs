using System.Net;
using System.Net.Http.Json;
using DeutschShikhi.Common;
using DeutschShikhi.Contracts.Identity;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Testcontainers.PostgreSql;
using Wolverine;
using Wolverine.Tracking;

namespace DeutschShikhi.Notification.Tests;

public sealed class NotificationServiceTests(NotificationApiFactory factory) : IClassFixture<NotificationApiFactory>
{
    [Fact]
    public async Task Info_endpoint_reports_service_name()
    {
        using var client = factory.CreateClient();

        var response = await client.GetAsync(new Uri("/api/notification/info", UriKind.Relative));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var info = await response.Content.ReadFromJsonAsync<ServiceInfo>();
        Assert.Equal(ServiceNames.Notification, info?.Service);
    }

    [Fact]
    public async Task UserRegistered_events_are_handled()
    {
        var message = new UserRegistered(Guid.NewGuid(), "learner@example.com", "Rahim", "bn");

        var session = await factory.Services.TrackActivity()
            .Timeout(TimeSpan.FromSeconds(30))
            .ExecuteAndWaitAsync((Func<IMessageContext, Task>)(context => context.InvokeAsync(message)));

        Assert.Equal(message.UserId, session.Executed.SingleMessage<UserRegistered>().UserId);
    }
}

/// <summary>The Notification API with a throwaway PostgreSQL for Wolverine's inbox; RabbitMQ is stubbed out.</summary>
public sealed class NotificationApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly PostgreSqlContainer database = new PostgreSqlBuilder("postgres:17-alpine").Build();

    public Task InitializeAsync() => database.StartAsync();

    async Task IAsyncLifetime.DisposeAsync()
    {
        await DisposeAsync();
        await database.DisposeAsync();
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting(
            "ConnectionStrings:" + ServiceNames.Database(ServiceNames.Notification), database.GetConnectionString());
        builder.UseSetting("ConnectionStrings:messaging", "amqp://guest:guest@localhost:5672");
        builder.ConfigureTestServices(services => services.DisableAllExternalWolverineTransports());
    }
}
