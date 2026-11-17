using System.Security.Cryptography;
using System.Text;
using DeutschShikhi.Identity.Api.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace DeutschShikhi.Identity.Api.Tokens;

public sealed record IssuedRefreshToken(string Token, DateTimeOffset ExpiresAt);

public sealed record RotatedRefreshToken(Guid UserId, IssuedRefreshToken Next);

/// <summary>
/// Issues, rotates and revokes refresh tokens. The token itself is 32 random bytes the
/// browser keeps in an HttpOnly cookie; the database only sees its hash.
/// </summary>
public sealed class RefreshTokenStore(AuthDbContext db, IOptions<JwtOptions> options, TimeProvider time)
{
    public async Task<IssuedRefreshToken> IssueAsync(Guid userId, CancellationToken cancellationToken)
    {
        var (entity, issued) = Create(userId, familyId: Guid.CreateVersion7());
        db.RefreshTokens.Add(entity);
        await db.SaveChangesAsync(cancellationToken);
        return issued;
    }

    /// <summary>
    /// Swaps a valid token for a new one. Returns null when the token is unknown, expired,
    /// already used (the whole family is then revoked) or was used by a parallel request.
    /// </summary>
    public async Task<RotatedRefreshToken?> RotateAsync(string token, CancellationToken cancellationToken)
    {
        var current = await FindAsync(token, cancellationToken);
        if (current is null)
        {
            return null;
        }

        var now = time.GetUtcNow();
        if (current.RevokedAt is not null)
        {
            // Reuse of an old token: someone else may hold a copy, so end that device's session.
            await RevokeFamilyAsync(current.FamilyId, cancellationToken);
            return null;
        }

        if (current.ExpiresAt <= now)
        {
            return null;
        }

        var (next, issued) = Create(current.UserId, current.FamilyId);
        current.RevokedAt = now;
        current.ReplacedById = next.Id;
        db.RefreshTokens.Add(next);

        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return null;
        }

        return new RotatedRefreshToken(current.UserId, issued);
    }

    /// <summary>Signs a device out: revokes the token and every token in its family.</summary>
    public async Task RevokeAsync(string token, CancellationToken cancellationToken)
    {
        var current = await FindAsync(token, cancellationToken);
        if (current is not null)
        {
            await RevokeFamilyAsync(current.FamilyId, cancellationToken);
        }
    }

    private Task<RefreshToken?> FindAsync(string token, CancellationToken cancellationToken)
    {
        var hash = Hash(token);
        return db.RefreshTokens.SingleOrDefaultAsync(t => t.TokenHash == hash, cancellationToken);
    }

    private Task<int> RevokeFamilyAsync(Guid familyId, CancellationToken cancellationToken)
    {
        var now = time.GetUtcNow();
        return db.RefreshTokens
            .Where(t => t.FamilyId == familyId && t.RevokedAt == null)
            .ExecuteUpdateAsync(set => set.SetProperty(t => t.RevokedAt, now), cancellationToken);
    }

    private (RefreshToken Entity, IssuedRefreshToken Issued) Create(Guid userId, Guid familyId)
    {
        var now = time.GetUtcNow();
        var token = Base64UrlEncoder.Encode(RandomNumberGenerator.GetBytes(32));
        var expires = now + options.Value.RefreshTokenLifetime;

        var entity = new RefreshToken
        {
            Id = Guid.CreateVersion7(),
            UserId = userId,
            FamilyId = familyId,
            TokenHash = Hash(token),
            CreatedAt = now,
            ExpiresAt = expires,
        };

        return (entity, new IssuedRefreshToken(token, expires));
    }

    private static string Hash(string token) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}
