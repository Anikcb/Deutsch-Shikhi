using System.ComponentModel.DataAnnotations;

namespace DeutschShikhi.Learning.Api.Progress;

/// <summary>
/// A card's scheduling state, exactly as the learner app's scheduler (srs.ts) produces it:
/// <paramref name="Due"/> in milliseconds since 1970, <paramref name="Interval"/> in days.
/// </summary>
public sealed record CardState(
    [property: Range(0, 32503680000000)] long Due,
    [property: Range(0, 36500)] int Interval,
    [property: Range(0, 1000000)] int Reps);

public sealed record CardDto(string Level, string Word, string PartOfSpeech, Guid? VocabularyId, CardState State);

/// <summary>A review the learner just did, with the state the app's scheduler computed.</summary>
public sealed record ReviewRequest(
    [property: Required, AllowedValues("A1", "A2", "B1", "B2", "C1", "C2")] string Level,
    [property: Required, StringLength(200)] string Word,
    [property: Required, StringLength(20)] string PartOfSpeech,
    Guid? VocabularyId,
    [property: Required, AllowedValues("again", "hard", "good", "easy")] string Grade,
    [property: Required] CardState State);

/// <summary>Progress kept on a device before signing in, uploaded once to merge with the account.</summary>
public sealed record ImportRequest([property: Required, MaxLength(10000)] IReadOnlyList<ImportCard> Cards);

public sealed record ImportCard(
    [property: Required, AllowedValues("A1", "A2", "B1", "B2", "C1", "C2")] string Level,
    [property: Required, StringLength(200)] string Word,
    [property: Required, StringLength(20)] string PartOfSpeech,
    Guid? VocabularyId,
    [property: Required] CardState State);

public sealed record ImportResult(int Added, int Updated, int Kept);

public sealed record Dashboard(
    int CardsStudied,
    int DueNow,
    int DueToday,
    int Learned,
    int ReviewsToday,
    int StreakDays,
    IReadOnlyList<DayCount> LastSevenDays,
    IReadOnlyList<LevelProgress> Levels);

public sealed record DayCount(DateOnly Date, int Reviews);

public sealed record LevelProgress(string Level, int Studied, int Learned);
