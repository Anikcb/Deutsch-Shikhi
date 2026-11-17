namespace DeutschShikhi.Contracts;

/// <summary>
/// RabbitMQ exchange names. Each event type has its own fan-out exchange; every service that
/// wants the event binds a queue of its own to it.
/// </summary>
public static class Exchanges
{
    public const string UserRegistered = "identity.user-registered";
}
