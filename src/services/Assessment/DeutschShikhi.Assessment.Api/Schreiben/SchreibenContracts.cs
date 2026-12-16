using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace DeutschShikhi.Assessment.Api.Schreiben;

/// <summary>A text in German, English and Bengali.</summary>
public sealed record TaskText(string De, string En, string Bn);

public sealed record WordRange(int Min, int Max);

/// <summary>A writing task in a list: enough to choose one.</summary>
public sealed record TaskSummary(string Id, string Level, string Kind, string Register, TaskText Situation, int PointCount, WordRange Words);

/// <summary>A writing task with the points the answer must cover.</summary>
public sealed record TaskDetail(
    string Id, string Level, string Kind, string Register, TaskText Situation, IReadOnlyList<TaskText> Points, WordRange Words);

public sealed record SubmitRequest(
    [property: Required, StringLength(40)] string TaskId,
    [property: Required, StringLength(SubmitRequest.MaxAnswerLength)] string Answer)
{
    public const int MaxAnswerLength = 2000;
}

/// <summary>Sent in lower case ("pending"), as the learner app's schreiben.ts expects.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<SubmissionStatus>))]
public enum SubmissionStatus
{
    /// <summary>Waiting for the model.</summary>
    [JsonStringEnumMemberName("pending")]
    Pending,

    /// <summary>The model is writing the feedback.</summary>
    [JsonStringEnumMemberName("working")]
    Working,

    /// <summary>Feedback is ready.</summary>
    [JsonStringEnumMemberName("ready")]
    Ready,

    /// <summary>No feedback: the model was down or did not reply with feedback. The learner can send the answer again.</summary>
    [JsonStringEnumMemberName("failed")]
    Failed,
}

/// <summary>
/// An answer and, once ready, the model's feedback (the JSON described in ml/schreiben-feedback/RUBRIC.md,
/// already repaired). <paramref name="Problems"/> lists rubric checks the feedback still fails: the app
/// shows such feedback with a stronger warning.
/// </summary>
public sealed record SubmissionDto(
    Guid Id,
    string TaskId,
    string Answer,
    SubmissionStatus Status,
    JsonElement? Feedback,
    IReadOnlyList<string> Problems,
    DateTimeOffset CreatedAt,
    DateTimeOffset? CompletedAt);
