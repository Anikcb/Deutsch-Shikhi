using System.Net;
using System.Text;
using System.Text.Json;
using DeutschShikhi.Assessment.Api.Schreiben;

namespace DeutschShikhi.Assessment.Tests;

public sealed class HttpFeedbackModelTests
{
    private sealed class Stub(HttpStatusCode status, string body) : HttpMessageHandler
    {
        public string? SentBody { get; private set; }

        public Uri? SentTo { get; private set; }

        public long? SentLength { get; private set; }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            SentTo = request.RequestUri;
            SentLength = request.Content!.Headers.ContentLength;
            SentBody = await request.Content!.ReadAsStringAsync(cancellationToken);
            return new HttpResponseMessage(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
        }
    }

    private static readonly JsonElement Task = JsonDocument.Parse("""{"id": "a1-message-004", "level": "A1"}""").RootElement;

    [Fact]
    public async Task Posts_the_task_and_answer_and_reads_the_result()
    {
        var stub = new Stub(HttpStatusCode.OK, """{"feedback": {"version": 1}, "fixes": ["type"], "problems": []}""");
        var model = new HttpFeedbackModel(new HttpClient(stub) { BaseAddress = new Uri("http://schreiben-model") });

        var result = await model.GetFeedbackAsync(Task, "Hallo", CancellationToken.None);

        Assert.Equal(new Uri("http://schreiben-model/feedback"), stub.SentTo);
        using var sent = JsonDocument.Parse(stub.SentBody!);
        Assert.Equal("a1-message-004", sent.RootElement.GetProperty("task").GetProperty("id").GetString());
        Assert.Equal("Hallo", sent.RootElement.GetProperty("answer").GetString());
        Assert.Equal(1, result.Feedback!.Value.GetProperty("version").GetInt32());
        Assert.Equal(["type"], result.Fixes);
        Assert.Empty(result.Problems);
    }

    [Fact]
    public async Task Sends_a_content_length_because_the_python_server_does_not_read_chunked_bodies()
    {
        var stub = new Stub(HttpStatusCode.OK, """{"feedback": null, "fixes": [], "problems": []}""");
        var model = new HttpFeedbackModel(new HttpClient(stub) { BaseAddress = new Uri("http://m") });

        await model.GetFeedbackAsync(Task, "Hallo", CancellationToken.None);

        Assert.Equal(Encoding.UTF8.GetByteCount(stub.SentBody!), stub.SentLength);
    }

    [Fact]
    public async Task A_reply_without_feedback_gives_null_feedback()
    {
        var stub = new Stub(HttpStatusCode.OK, """{"feedback": null, "fixes": [], "problems": ["not json"]}""");
        var model = new HttpFeedbackModel(new HttpClient(stub) { BaseAddress = new Uri("http://m") });

        var result = await model.GetFeedbackAsync(Task, "Hallo", CancellationToken.None);

        Assert.Null(result.Feedback);
        Assert.Equal(["not json"], result.Problems);
    }

    [Fact]
    public async Task An_error_status_throws()
    {
        var model = new HttpFeedbackModel(new HttpClient(new Stub(HttpStatusCode.BadRequest, "{}")) { BaseAddress = new Uri("http://m") });

        await Assert.ThrowsAsync<HttpRequestException>(() => model.GetFeedbackAsync(Task, "Hallo", CancellationToken.None));
    }
}
