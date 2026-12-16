using System.Net;
using System.Net.Http.Json;
using DeutschShikhi.Common;

namespace DeutschShikhi.Assessment.Tests;

public sealed class ServiceInfoTests(AssessmentApiFactory factory) : IClassFixture<AssessmentApiFactory>
{
    [Fact]
    public async Task Info_endpoint_reports_service_name()
    {
        using var client = factory.CreateClient();

        var response = await client.GetAsync(new Uri("/api/assessment/info", UriKind.Relative));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var info = await response.Content.ReadFromJsonAsync<ServiceInfo>();
        Assert.Equal(ServiceNames.Assessment, info?.Service);
    }
}
