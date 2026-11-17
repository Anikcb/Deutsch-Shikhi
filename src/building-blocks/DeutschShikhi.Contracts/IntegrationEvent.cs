namespace DeutschShikhi.Contracts;

/// <summary>
/// Base type for every event published between services.
/// Events are immutable facts named in the past tense; consumers must be idempotent
/// and use <see cref="EventId"/> to skip duplicates.
/// </summary>
public abstract record IntegrationEvent
{
    public Guid EventId { get; init; } = Guid.NewGuid();

    public DateTimeOffset OccurredAt { get; init; } = DateTimeOffset.UtcNow;
}
