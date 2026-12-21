namespace DeutschShikhi.Content.Api.Data;

/// <summary>
/// One grammar, listening or reading lesson, one set of speaking tasks, or one mock exam. The whole lesson is kept as the validated JSON document
/// (<see cref="Body"/>); the list columns are copied out of it so a level's lessons can be
/// listed without reading every document. <see cref="Id"/> survives re-imports (matched by slug).
/// </summary>
public sealed class Lesson
{
    public Guid Id { get; set; }

    /// <summary>"grammar", "listening", "reading", "speaking" or "tests" (mock exams).</summary>
    public required string Kind { get; set; }

    /// <summary>CEFR level, e.g. "A1".</summary>
    public required string Level { get; set; }

    /// <summary>URL name, unique per kind, e.g. "modal-verbs".</summary>
    public required string Slug { get; set; }

    public required string TitleEn { get; set; }

    public required string TitleBn { get; set; }

    public required string SummaryEn { get; set; }

    public required string SummaryBn { get; set; }

    /// <summary>Exercises (grammar) or questions (listening, reading) in the lesson.</summary>
    public int ExerciseCount { get; set; }

    /// <summary>The lesson as imported, stored as jsonb.</summary>
    public required string Body { get; set; }

    /// <summary>Position in the source files, so a level's lessons keep their order.</summary>
    public int SortOrder { get; set; }

    public required string ContentHash { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }
}
