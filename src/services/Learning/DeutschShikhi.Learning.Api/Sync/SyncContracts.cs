using System.ComponentModel.DataAnnotations;
using System.Text.Json;

namespace DeutschShikhi.Learning.Api.Sync;

/// <summary>The learner app keeps to the same limits (account-sync.ts).</summary>
public static class SyncLimits
{
    public const int Changes = 200;
    public const int KeyLength = 1000;
    public const int DataLength = 20000;
}

/// <summary>
/// What changed on a device, and the version up to which it knows the account
/// (<paramref name="Since"/>, 0 for a device that knows nothing yet).
/// </summary>
public sealed record SyncRequest(
    [property: Range(0, long.MaxValue)] long Since,
    [property: Required, MaxLength(SyncLimits.Changes)] IReadOnlyList<SyncChange> Changes);

/// <summary>
/// One item to save. It is accepted only if the account still has the version the device last saw
/// (<paramref name="Base"/>, 0 for none). The app owns the shape of <paramref name="Data"/>.
/// </summary>
public sealed record SyncChange(
    [property: Required, AllowedValues("mistake", "lesson", "plan")] string Kind,
    [property: Required, StringLength(SyncLimits.KeyLength)] string Key,
    [property: Range(0, long.MaxValue)] long Base,
    JsonElement Data);

public sealed record SyncItem(string Kind, string Key, long Version, JsonElement Data);

/// <summary>
/// Everything newer than the request's version, the accepted changes included. A change that is
/// missing or different here was refused; the device merges the two and tries again.
/// </summary>
public sealed record SyncResponse(long Version, IReadOnlyList<SyncItem> Items);
