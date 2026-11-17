namespace DeutschShikhi.Identity.Api.Tokens;

/// <summary>Settings for the tokens Identity issues (configuration section "Jwt").</summary>
public sealed class JwtOptions
{
    public const string Section = "Jwt";

    public string Issuer { get; set; } = "deutsch-shikhi-identity";

    public string Audience { get; set; } = "deutsch-shikhi";

    /// <summary>Short, because an access token cannot be revoked before it expires.</summary>
    public TimeSpan AccessTokenLifetime { get; set; } = TimeSpan.FromMinutes(15);

    public TimeSpan RefreshTokenLifetime { get; set; } = TimeSpan.FromDays(30);

    /// <summary>
    /// RSA private key in PEM format. Required outside Development; in Development a
    /// temporary key is generated at startup, so tokens stop working when the service restarts
    /// (the browser then silently gets a new one with its refresh token).
    /// </summary>
    public string? SigningKeyPem { get; set; }
}
