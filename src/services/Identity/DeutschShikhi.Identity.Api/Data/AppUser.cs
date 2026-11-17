using Microsoft.AspNetCore.Identity;

namespace DeutschShikhi.Identity.Api.Data;

/// <summary>
/// A learner, teacher or admin account. ASP.NET Core Identity supplies the email,
/// password hash, lockout counters and security stamp; the rest is our profile.
/// </summary>
public sealed class AppUser : IdentityUser<Guid>
{
    public required string DisplayName { get; set; }

    /// <summary>UI language: "bn" (Bengali) or "en" (English).</summary>
    public string PreferredLanguage { get; set; } = "bn";

    /// <summary>Why the learner studies German, e.g. "ausbildung". Optional.</summary>
    public string? Goal { get; set; }

    /// <summary>CEFR level the learner starts at, e.g. "A1".</summary>
    public string StartLevel { get; set; } = "A1";

    public DateTimeOffset CreatedAt { get; set; }
}
