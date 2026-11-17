using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace DeutschShikhi.Common;

/// <summary>
/// Conventions every Deutsch-Shikhi service follows: problem-details errors,
/// an OpenAPI document and an info endpoint, all under <c>/api/{service}</c>
/// so the gateway can route by path prefix.
/// </summary>
public static class ApiDefaults
{
    public static IHostApplicationBuilder AddApiDefaults(this IHostApplicationBuilder builder)
    {
        ArgumentNullException.ThrowIfNull(builder);

        builder.Services.AddProblemDetails();
        builder.Services.AddOpenApi();

        return builder;
    }

    public static WebApplication UseApiDefaults(this WebApplication app, string serviceName)
    {
        ArgumentNullException.ThrowIfNull(app);
        ArgumentException.ThrowIfNullOrWhiteSpace(serviceName);

        app.UseExceptionHandler();
        app.UseStatusCodePages();

        if (app.Environment.IsDevelopment())
        {
            app.MapOpenApi($"/api/{serviceName}/openapi/{{documentName}}.json");
        }

        app.MapGet($"/api/{serviceName}/info", (IHostEnvironment env) =>
                TypedResults.Ok(new ServiceInfo(serviceName, ServiceInfo.CurrentVersion, env.EnvironmentName)))
            .WithName("GetServiceInfo")
            .WithTags("Info");

        return app;
    }
}
