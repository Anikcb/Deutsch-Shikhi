using DeutschShikhi.Contracts.Identity;

namespace DeutschShikhi.Notification.Api.Handlers;

/// <summary>
/// Reacts to new accounts from the Identity service. For now it only records the event;
/// the welcome email follows once email delivery is set up.
/// </summary>
public sealed partial class UserRegisteredHandler(ILogger<UserRegisteredHandler> logger)
{
    public void Handle(UserRegistered message)
    {
        ArgumentNullException.ThrowIfNull(message);

        // The email address is personal data, so only the id and language are logged.
        LogWelcomeDue(logger, message.UserId, message.PreferredLanguage);
    }

    [LoggerMessage(Level = LogLevel.Information,
        Message = "New learner {UserId} registered; a welcome message in '{Language}' is due.")]
    private static partial void LogWelcomeDue(ILogger logger, Guid userId, string language);
}
