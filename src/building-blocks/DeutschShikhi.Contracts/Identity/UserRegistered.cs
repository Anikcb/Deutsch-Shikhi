namespace DeutschShikhi.Contracts.Identity;

/// <summary>Published by Identity when a new account is created.</summary>
public sealed record UserRegistered(Guid UserId, string Email, string DisplayName, string PreferredLanguage)
    : IntegrationEvent;
