using System.ComponentModel.DataAnnotations;

namespace DeutschShikhi.Identity.Api.Data;

/// <summary>
/// One refresh token. Only the SHA-256 hash of the token is stored, so a database leak
/// does not hand out working tokens. Every use replaces the token with a new one in the
/// same <see cref="FamilyId"/> (one family = one signed-in device); presenting a token
/// that was already replaced means it was stolen or copied, and the whole family is revoked.
/// </summary>
public sealed class RefreshToken
{
    public Guid Id { get; set; }

    public Guid UserId { get; set; }

    public Guid FamilyId { get; set; }

    public required string TokenHash { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset ExpiresAt { get; set; }

    public DateTimeOffset? RevokedAt { get; set; }

    public Guid? ReplacedById { get; set; }

    /// <summary>PostgreSQL's xmin column: stops two parallel requests from rotating the same token.</summary>
    [Timestamp]
    public uint Version { get; set; }
}
