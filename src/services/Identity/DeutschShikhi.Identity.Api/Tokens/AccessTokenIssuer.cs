using DeutschShikhi.Identity.Api.Data;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using JwtClaims = Microsoft.IdentityModel.JsonWebTokens.JwtRegisteredClaimNames;

namespace DeutschShikhi.Identity.Api.Tokens;

public sealed record AccessToken(string Token, DateTimeOffset ExpiresAt);

/// <summary>Creates short-lived, signed JWT access tokens.</summary>
public sealed class AccessTokenIssuer(SigningKeys keys, IOptions<JwtOptions> options, TimeProvider time)
{
    private static readonly JsonWebTokenHandler Handler = new();

    public AccessToken Issue(AppUser user, IReadOnlyCollection<string> roles)
    {
        ArgumentNullException.ThrowIfNull(user);
        ArgumentNullException.ThrowIfNull(roles);

        var settings = options.Value;
        var now = time.GetUtcNow();
        var expires = now + settings.AccessTokenLifetime;

        var claims = new Dictionary<string, object>
        {
            [JwtClaims.Sub] = user.Id.ToString(),
            [JwtClaims.Email] = user.Email ?? string.Empty,
            [JwtClaims.Name] = user.DisplayName,
            [JwtClaims.Jti] = Guid.NewGuid().ToString(),
        };
        if (roles.Count > 0)
        {
            claims[AuthClaims.Role] = roles.ToArray();
        }

        var token = Handler.CreateToken(new SecurityTokenDescriptor
        {
            Issuer = settings.Issuer,
            Audience = settings.Audience,
            IssuedAt = now.UtcDateTime,
            NotBefore = now.UtcDateTime,
            Expires = expires.UtcDateTime,
            Claims = claims,
            SigningCredentials = keys.Credentials,
        });

        return new AccessToken(token, expires);
    }

    /// <summary>The checks every service runs on an incoming access token.</summary>
    public static TokenValidationParameters ValidationParameters(JwtOptions settings, SecurityKey publicKey)
    {
        ArgumentNullException.ThrowIfNull(settings);

        return new TokenValidationParameters
        {
            ValidIssuer = settings.Issuer,
            ValidAudience = settings.Audience,
            IssuerSigningKey = publicKey,
            ValidAlgorithms = [SecurityAlgorithms.RsaSha256],
            NameClaimType = JwtClaims.Name,
            RoleClaimType = AuthClaims.Role,
            ClockSkew = TimeSpan.FromSeconds(30),
        };
    }
}

public static class AuthClaims
{
    public const string Role = "role";
}
