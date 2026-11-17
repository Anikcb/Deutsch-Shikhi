using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.IdentityModel.Tokens;

namespace DeutschShikhi.Common;

/// <summary>
/// Lets a service accept the access tokens issued by the Identity service. The service reads
/// Identity's discovery document (through Aspire service discovery) to find the public signing
/// keys, caches them, and re-reads them when a token carries an unknown key id, e.g. after
/// Identity restarted with a new development key.
/// </summary>
public static class IdentityAuthentication
{
    /// <summary>Claim holding the user id.</summary>
    public const string UserIdClaim = "sub";

    public static IHostApplicationBuilder AddIdentityAuthentication(this IHostApplicationBuilder builder)
    {
        ArgumentNullException.ThrowIfNull(builder);
        var jwt = builder.Configuration.GetSection("Jwt");

        builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(options =>
        {
            options.MetadataAddress = jwt["MetadataAddress"]
                ?? $"https+http://{ServiceNames.Identity}/api/identity/.well-known/openid-configuration";
            // The metadata comes from Identity over the internal network, addressed by service
            // discovery ("https+http://identity"), which the HTTPS check cannot recognise.
            options.RequireHttpsMetadata = false;
            options.MapInboundClaims = false;
            options.TokenValidationParameters = new TokenValidationParameters
            {
                ValidIssuer = jwt["Issuer"] ?? "deutsch-shikhi-identity",
                ValidAudience = jwt["Audience"] ?? "deutsch-shikhi",
                ValidAlgorithms = [SecurityAlgorithms.RsaSha256],
                NameClaimType = "name",
                RoleClaimType = "role",
                ClockSkew = TimeSpan.FromSeconds(30),
            };
        });

        // Fetch the metadata with an HttpClient from the factory, which resolves service names.
        builder.Services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
            .Configure<IHttpClientFactory>((options, clients) => options.Backchannel = clients.CreateClient("identity-metadata"));
        builder.Services.AddAuthorization();

        return builder;
    }
}
