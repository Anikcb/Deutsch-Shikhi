using System.Net;
using System.Net.Http.Json;
using DeutschShikhi.Common;
using Microsoft.AspNetCore.Mvc.Testing;

namespace DeutschShikhi.Notification.Tests;

public sealed class ServiceInfoTests(ServiceFactory factory) : IClassFixture<ServiceFactory>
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
}

public sealed class ServiceFactory : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(Microsoft.AspNetCore.Hosting.IWebHostBuilder builder)
    {
        // A placeholder connection string: the info endpoint never opens a connection.
        builder.UseSetting(
            "ConnectionStrings:" + ServiceNames.Database(ServiceNames.Notification),
            "Host=localhost;Database=test;Username=test;Password=test");
    }
}
