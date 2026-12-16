using System.Net.Http.Json;
using System.Text.Json;

namespace DeutschShikhi.Assessment.Api.Schreiben;

/// <summary>What the model server returns: repaired feedback (null if the reply was not feedback),
/// the repairs it made, and the rubric checks the feedback still fails.</summary>
public sealed record ModelResult(JsonElement? Feedback, IReadOnlyList<string> Fixes, IReadOnlyList<string> Problems);

public interface IFeedbackModel
{
    Task<ModelResult> GetFeedbackAsync(JsonElement task, string answer, CancellationToken cancellationToken);
}

/// <summary>Calls the model server (ml/schreiben-feedback/local_model.py serve): POST /feedback.</summary>
public sealed class HttpFeedbackModel(HttpClient http) : IFeedbackModel
{
    public async Task<ModelResult> GetFeedbackAsync(JsonElement task, string answer, CancellationToken cancellationToken)
    {
        // Buffered, so the request has a Content-Length: a streamed (chunked) body is not what a
        // simple HTTP server expects, and this one is small.
        using var content = JsonContent.Create(new { task, answer });
        await content.LoadIntoBufferAsync(cancellationToken);
        using var response = await http.PostAsync(new Uri("feedback", UriKind.Relative), content, cancellationToken);
        response.EnsureSuccessStatusCode();
        var body = await response.Content.ReadFromJsonAsync<Reply>(cancellationToken)
            ?? throw new JsonException("empty reply from the feedback model");
        JsonElement? feedback = body.Feedback is { ValueKind: JsonValueKind.Object } f ? f : null;
        return new ModelResult(feedback, body.Fixes ?? [], body.Problems ?? []);
    }

    private sealed record Reply(JsonElement? Feedback, List<string>? Fixes, List<string>? Problems);
}
