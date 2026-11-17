using System.ComponentModel.DataAnnotations;

namespace DeutschShikhi.Identity.Api.Auth;

public sealed record RegisterRequest(
    [property: Required, EmailAddress, StringLength(254)] string Email,
    [property: Required, StringLength(128, MinimumLength = 8)] string Password,
    [property: Required, StringLength(100, MinimumLength = 1)] string DisplayName,
    [property: AllowedValues("bn", "en")] string PreferredLanguage = "bn",
    [property: AllowedValues(null, "ausbildung", "university", "work", "family", "exam")] string? Goal = null,
    [property: AllowedValues("A1", "A2", "B1", "B2", "C1", "C2")] string StartLevel = "A1");

public sealed record LoginRequest(
    [property: Required, EmailAddress, StringLength(254)] string Email,
    [property: Required, StringLength(128)] string Password);

public sealed record UserProfile(
    Guid Id,
    string Email,
    string DisplayName,
    string PreferredLanguage,
    string? Goal,
    string StartLevel,
    IReadOnlyCollection<string> Roles);

/// <summary>
/// Returned by register, login and refresh. The refresh token is not in the body:
/// it travels in an HttpOnly cookie that page scripts cannot read.
/// </summary>
public sealed record AuthResponse(string AccessToken, DateTimeOffset ExpiresAt, UserProfile User);
