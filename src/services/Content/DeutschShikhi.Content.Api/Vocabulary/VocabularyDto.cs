using System.Text.Json.Serialization;
using DeutschShikhi.Content.Api.Data;

namespace DeutschShikhi.Content.Api.Vocabulary;

/// <summary>
/// A vocabulary entry as the API returns it and the import reads it: the format of
/// content-samples/vocabulary/vocabulary.schema.json, plus <see cref="Id"/> in responses.
/// </summary>
public sealed record VocabularyDto
{
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public Guid? Id { get; init; }

    public required string Word { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Article { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Plural { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool PluralOnly { get; init; }

    public required string PartOfSpeech { get; init; }

    public required string Level { get; init; }

    public required string Topic { get; init; }

    public required MeaningsDto Meanings { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<ExampleDto>? Examples { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public VerbDto? Verb { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Audio { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public SourceDto? Source { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<string>? NeedsReview { get; init; }

    public static VocabularyDto From(VocabularyEntry entry)
    {
        ArgumentNullException.ThrowIfNull(entry);
        return new VocabularyDto
        {
            Id = entry.Id,
            Word = entry.Word,
            Article = entry.Article,
            Plural = entry.Plural,
            PluralOnly = entry.PluralOnly,
            PartOfSpeech = entry.PartOfSpeech,
            Level = entry.Level,
            Topic = entry.Topic,
            Meanings = new MeaningsDto(entry.MeaningBn, entry.MeaningEn),
            Examples = entry.Examples.Count == 0 ? null : [.. entry.Examples.Select(e => new ExampleDto(e.De, e.Bn, e.En))],
            Verb = entry.Verb is null ? null : new VerbDto
            {
                Reflexive = entry.Verb.Reflexive,
                SeparablePrefix = entry.Verb.SeparablePrefix,
                Auxiliary = entry.Verb.Auxiliary,
                Praesens = new PresentDto(entry.Verb.Praesens.Ich, entry.Verb.Praesens.Du, entry.Verb.Praesens.Er,
                    entry.Verb.Praesens.Wir, entry.Verb.Praesens.Ihr, entry.Verb.Praesens.Sie),
                Praeteritum = entry.Verb.Praeteritum,
                Partizip2 = entry.Verb.Partizip2,
            },
            Audio = entry.Audio,
            Source = entry.Source is null ? null : new SourceDto(entry.Source.Name, entry.Source.Url, entry.Source.License),
            NeedsReview = entry.NeedsReview.Count == 0 ? null : entry.NeedsReview,
        };
    }
}

public sealed record MeaningsDto(
    string Bn,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? En);

public sealed record ExampleDto(
    string De,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Bn,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? En);

public sealed record VerbDto
{
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public bool? Reflexive { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? SeparablePrefix { get; init; }

    public required string Auxiliary { get; init; }

    public required PresentDto Praesens { get; init; }

    public required string Praeteritum { get; init; }

    public required string Partizip2 { get; init; }
}

public sealed record PresentDto(string Ich, string Du, string Er, string Wir, string Ihr, string Sie);

public sealed record SourceDto(string Name, string Url, string License);

/// <summary>A level with its topics, for the level overview.</summary>
public sealed record LevelSummary(string Code, int Entries, IReadOnlyList<TopicSummary> Topics);

public sealed record TopicSummary(string Name, int Entries);
