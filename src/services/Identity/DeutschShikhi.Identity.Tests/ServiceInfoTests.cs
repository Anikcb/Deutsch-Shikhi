using System.Net;
using System.Net.Http.Json;
using DeutschShikhi.Common;

namespace DeutschShikhi.Identity.Tests;

public sealed class ServiceInfoTests(IdentityApiFactory factory) : IClassFixture<IdentityApiFactory>
{
    [Fact]
    public async Task Info_endpoint_reports_service_name()
    {
        using var client = factory.CreateApiClient();

        var response = await client.GetAsync(new Uri("/api/identity/info", UriKind.Relative));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var info = await response.Content.ReadFromJsonAsync<ServiceInfo>();
        Assert.Equal(ServiceNames.Identity, info?.Service);
    }
}
