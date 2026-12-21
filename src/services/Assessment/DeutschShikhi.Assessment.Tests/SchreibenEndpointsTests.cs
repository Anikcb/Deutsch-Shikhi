using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using DeutschShikhi.Assessment.Api.Schreiben;

namespace DeutschShikhi.Assessment.Tests;

public sealed class SchreibenTasksTests(AssessmentApiFactory factory) : IClassFixture<AssessmentApiFactory>
{
    [Fact]
    public async Task Tasks_are_public_and_filtered_by_level()
    {
        using var client = factory.CreateClient();

        var a1 = await client.GetFromJsonAsync<List<TaskSummary>>("/api/assessment/schreiben/tasks?level=A1");
        var a2 = await client.GetFromJsonAsync<List<TaskSummary>>("/api/assessment/schreiben/tasks?level=A2");

        Assert.Equal(15, a1!.Count);
        Assert.Equal(25, a2!.Count);
        Assert.All(a1, t => Assert.Equal("A1", t.Level));
        Assert.Equal(a1.OrderBy(t => t.Id, StringComparer.Ordinal).Select(t => t.Id), a1.Select(t => t.Id));
        Assert.False(string.IsNullOrWhiteSpace(a1[0].Situation.Bn));
    }

    [Fact]
    public async Task One_task_has_its_points_and_word_range()
    {
        using var client = factory.CreateClient();

        var task = await client.GetFromJsonAsync<TaskDetail>("/api/assessment/schreiben/tasks/a1-message-004");

        Assert.Equal(("a1-message-004", "A1", "message", "informal"), (task!.Id, task.Level, task.Kind, task.Register));
        Assert.Equal(2, task.Points.Count);
        Assert.Equal((20, 40), (task.Words.Min, task.Words.Max));
    }

    [Fact]
    public async Task An_unknown_task_is_404()
    {
        using var client = factory.CreateClient();

        var response = await client.GetAsync(new Uri("/api/assessment/schreiben/tasks/nope", UriKind.Relative));

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }
}

public sealed class SubmissionsTests(AssessmentApiFactory factory) : IClassFixture<AssessmentApiFactory>
{
    private const string Answer = "Hallo Mia, mein Bus hat Verspätung. Ich komme 20 Minuten später, um 19:20 Uhr. Bis gleich! Rahim";

    private static async Task<SubmissionDto> Submit(HttpClient client, string taskId = "a1-message-004", string answer = Answer)
    {
        var response = await client.PostAsJsonAsync("/api/assessment/schreiben/submissions", new SubmitRequest(taskId, answer));
        Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<SubmissionDto>())!;
    }

    private static async Task<SubmissionDto> Get(HttpClient client, Guid id) =>
        (await client.GetFromJsonAsync<SubmissionDto>($"/api/assessment/schreiben/submissions/{id}"))!;

    [Fact]
    public async Task Submitting_needs_a_signed_in_learner()
    {
        using var anonymous = factory.CreateClient();

        var response = await anonymous.PostAsJsonAsync("/api/assessment/schreiben/submissions", new SubmitRequest("a1-message-004", Answer));

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task A_submission_waits_then_gets_the_models_feedback()
    {
        using var client = factory.ClientFor(Guid.NewGuid());

        var submitted = await Submit(client);
        Assert.Equal(SubmissionStatus.Pending, submitted.Status);
        Assert.Null(submitted.Feedback);

        Assert.True(await factory.ProcessNextAsync());
        var done = await Get(client, submitted.Id);

        Assert.Equal(SubmissionStatus.Ready, done.Status);
        Assert.Equal("Hallo!", done.Feedback!.Value.GetProperty("correctedText").GetString());
        Assert.Empty(done.Problems);
        Assert.NotNull(done.CompletedAt);
        Assert.Contains(("a1-message-004", Answer), factory.Model.Calls);
    }

    [Fact]
    public async Task Status_is_sent_in_lower_case_as_the_learner_app_expects()
    {
        using var client = factory.ClientFor(Guid.NewGuid());

        var response = await client.PostAsJsonAsync("/api/assessment/schreiben/submissions", new SubmitRequest("a1-message-004", Answer));
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());

        Assert.Equal("pending", json.RootElement.GetProperty("status").GetString());
        while (await factory.ProcessNextAsync())
        {
        }
    }

    [Fact]
    public async Task The_model_gets_the_whole_task()
    {
        JsonElement? seen = null;
        factory.Model.Next = (task, _) => { seen = task.Clone(); return FakeFeedbackModel.Good; };
        using var client = factory.ClientFor(Guid.NewGuid());

        await Submit(client, "a2-email-006");
        await factory.ProcessNextAsync();
        factory.Model.Next = (_, _) => FakeFeedbackModel.Good;

        Assert.Equal("A2", seen!.Value.GetProperty("level").GetString());
        Assert.Equal(3, seen.Value.GetProperty("points").GetArrayLength());
        Assert.Equal("formal", seen.Value.GetProperty("register").GetString());
    }

    [Fact]
    public async Task A_reply_that_is_not_feedback_fails_the_submission()
    {
        factory.Model.Next = (_, _) => new ModelResult(null, [], ["the model did not reply with one JSON object"]);
        using var client = factory.ClientFor(Guid.NewGuid());

        var submitted = await Submit(client);
        await factory.ProcessNextAsync();
        factory.Model.Next = (_, _) => FakeFeedbackModel.Good;

        var done = await Get(client, submitted.Id);
        Assert.Equal(SubmissionStatus.Failed, done.Status);
        Assert.Null(done.Feedback);
    }

    [Fact]
    public async Task A_model_that_is_down_fails_the_submission_and_the_worker_goes_on()
    {
        factory.Model.Next = (_, _) => throw new HttpRequestException("connection refused");
        using var client = factory.ClientFor(Guid.NewGuid());

        var submitted = await Submit(client);
        Assert.True(await factory.ProcessNextAsync());
        factory.Model.Next = (_, _) => FakeFeedbackModel.Good;

        Assert.Equal(SubmissionStatus.Failed, (await Get(client, submitted.Id)).Status);
    }

    [Fact]
    public async Task Nothing_waiting_means_nothing_to_do()
    {
        while (await factory.ProcessNextAsync())
        {
        }

        Assert.False(await factory.ProcessNextAsync());
    }

    [Theory]
    [InlineData("a1-message-004", "   ")]
    [InlineData("", Answer)]
    public async Task An_empty_answer_or_task_is_rejected(string taskId, string answer)
    {
        using var client = factory.ClientFor(Guid.NewGuid());

        var response = await client.PostAsJsonAsync("/api/assessment/schreiben/submissions", new SubmitRequest(taskId, answer));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task A_very_long_answer_is_rejected()
    {
        using var client = factory.ClientFor(Guid.NewGuid());

        var response = await client.PostAsJsonAsync("/api/assessment/schreiben/submissions",
            new SubmitRequest("a1-message-004", new string('a', 2001)));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task An_unknown_task_is_404()
    {
        using var client = factory.ClientFor(Guid.NewGuid());

        var response = await client.PostAsJsonAsync("/api/assessment/schreiben/submissions", new SubmitRequest("nope", Answer));

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task One_answer_at_a_time_per_learner()
    {
        using var client = factory.ClientFor(Guid.NewGuid());

        await Submit(client);
        var second = await client.PostAsJsonAsync("/api/assessment/schreiben/submissions", new SubmitRequest("a1-message-004", Answer + " Tschüss"));

        Assert.Equal(HttpStatusCode.Conflict, second.StatusCode);
        // The app shows the "detail" of a problem response to the learner.
        var problem = await second.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Your previous answer is still being checked.", problem.GetProperty("detail").GetString());
        while (await factory.ProcessNextAsync())
        {
        }
    }

    [Fact]
    public async Task A_daily_limit_protects_the_model()
    {
        using var client = factory.ClientFor(Guid.NewGuid());

        for (var i = 0; i < 3; i++)
        {
            await Submit(client, answer: $"{Answer} {i}");
            while (await factory.ProcessNextAsync())
            {
            }
        }

        var fourth = await client.PostAsJsonAsync("/api/assessment/schreiben/submissions", new SubmitRequest("a1-message-004", Answer + " 4"));
        Assert.Equal(HttpStatusCode.TooManyRequests, fourth.StatusCode);
    }

    [Fact]
    public async Task Learners_only_see_their_own_submissions()
    {
        using var rahim = factory.ClientFor(Guid.NewGuid());
        using var nusrat = factory.ClientFor(Guid.NewGuid());

        var mine = await Submit(rahim);

        Assert.Equal(HttpStatusCode.NotFound,
            (await nusrat.GetAsync(new Uri($"/api/assessment/schreiben/submissions/{mine.Id}", UriKind.Relative))).StatusCode);
        Assert.Empty((await nusrat.GetFromJsonAsync<List<SubmissionDto>>("/api/assessment/schreiben/submissions"))!);
        var list = await rahim.GetFromJsonAsync<List<SubmissionDto>>("/api/assessment/schreiben/submissions?taskId=a1-message-004");
        Assert.Equal(mine.Id, Assert.Single(list!).Id);
        while (await factory.ProcessNextAsync())
        {
        }
    }
}
