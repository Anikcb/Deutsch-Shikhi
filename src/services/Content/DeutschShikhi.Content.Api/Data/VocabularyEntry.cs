namespace DeutschShikhi.Content.Api.Data;

/// <summary>
/// One word or phrase of a level. <see cref="Id"/> is permanent: re-importing the vocabulary
/// files keeps it for the same word, so other services (e.g. Learning) can refer to it.
/// </summary>
public sealed class VocabularyEntry
{
    public Guid Id { get; set; }

    /// <summary>CEFR level, e.g. "A1".</summary>
    public required string Level { get; set; }

    public required string Topic { get; set; }

    public required string Word { get; set; }

    public string? Article { get; set; }

    public string? Plural { get; set; }

    public bool PluralOnly { get; set; }

    public required string PartOfSpeech { get; set; }

    public required string MeaningBn { get; set; }

    public string? MeaningEn { get; set; }

    public List<Example> Examples { get; set; } = [];

    public VerbForms? Verb { get; set; }

    /// <summary>Media asset id of the pronunciation, filled once audio exists.</summary>
    public string? Audio { get; set; }

    public SourceInfo? Source { get; set; }

    /// <summary>Fields an editor still has to check, e.g. "meanings.bn".</summary>
    public List<string> NeedsReview { get; set; } = [];

    /// <summary>Position in the source files, so lists keep their topic order.</summary>
    public int SortOrder { get; set; }

    /// <summary>Hash of the imported file entry; an unchanged hash means nothing to update.</summary>
    public required string ContentHash { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }
}

public sealed class Example
{
    public required string De { get; set; }

    public string? Bn { get; set; }

    public string? En { get; set; }
}

public sealed class VerbForms
{
    public bool? Reflexive { get; set; }

    public string? SeparablePrefix { get; set; }

    public required string Auxiliary { get; set; }

    public required PresentTense Praesens { get; set; }

    public required string Praeteritum { get; set; }

    public required string Partizip2 { get; set; }
}

public sealed class PresentTense
{
    public required string Ich { get; set; }

    public required string Du { get; set; }

    public required string Er { get; set; }

    public required string Wir { get; set; }

    public required string Ihr { get; set; }

    public required string Sie { get; set; }
}

public sealed class SourceInfo
{
    public required string Name { get; set; }

    public required string Url { get; set; }

    public required string License { get; set; }
}
