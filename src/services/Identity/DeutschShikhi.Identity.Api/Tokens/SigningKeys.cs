using System.Security.Cryptography;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace DeutschShikhi.Identity.Api.Tokens;

/// <summary>
/// The RSA key that signs access tokens (RS256). Identity alone holds the private half;
/// other services only need the public half, published at <c>/api/identity/.well-known/jwks.json</c>,
/// so they can check tokens but never create them.
/// </summary>
public sealed partial class SigningKeys : IDisposable
{
    private readonly RSA rsa;

    public SigningKeys(IOptions<JwtOptions> options, IHostEnvironment environment, ILogger<SigningKeys> logger)
    {
        ArgumentNullException.ThrowIfNull(options);
        ArgumentNullException.ThrowIfNull(environment);

        var pem = options.Value.SigningKeyPem;
        rsa = RSA.Create(2048);

        if (!string.IsNullOrWhiteSpace(pem))
        {
            rsa.ImportFromPem(pem);
        }
        else if (environment.IsDevelopment())
        {
            LogTemporaryKey(logger);
        }
        else
        {
            rsa.Dispose();
            throw new InvalidOperationException(
                $"{JwtOptions.Section}:{nameof(JwtOptions.SigningKeyPem)} must be set outside Development.");
        }

        var publicKey = new RsaSecurityKey(rsa.ExportParameters(includePrivateParameters: false));
        var keyId = Base64UrlEncoder.Encode(publicKey.ComputeJwkThumbprint());

        PrivateKey = new RsaSecurityKey(rsa) { KeyId = keyId };
        PublicKey = new RsaSecurityKey(rsa.ExportParameters(includePrivateParameters: false)) { KeyId = keyId };
        Credentials = new SigningCredentials(PrivateKey, SecurityAlgorithms.RsaSha256);
    }

    public RsaSecurityKey PrivateKey { get; }

    public RsaSecurityKey PublicKey { get; }

    public SigningCredentials Credentials { get; }

    /// <summary>The public key as a JSON Web Key Set, the standard format JWT libraries read.</summary>
    public object Jwks()
    {
        var jwk = JsonWebKeyConverter.ConvertFromRSASecurityKey(PublicKey);
        return new
        {
            keys = new[]
            {
                new { kty = jwk.Kty, use = "sig", alg = SecurityAlgorithms.RsaSha256, kid = jwk.Kid, n = jwk.N, e = jwk.E },
            },
        };
    }

    public void Dispose() => rsa.Dispose();

    [LoggerMessage(Level = LogLevel.Warning,
        Message = "No Jwt:SigningKeyPem configured; using a temporary signing key. Tokens become invalid on restart.")]
    private static partial void LogTemporaryKey(ILogger logger);
}
