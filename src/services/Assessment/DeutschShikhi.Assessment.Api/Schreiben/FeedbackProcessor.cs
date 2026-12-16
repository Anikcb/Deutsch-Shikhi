using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace DeutschShikhi.Assessment.Api.Schreiben;

/// <summary>One step of the feedback queue: the oldest waiting answer goes to the model.</summary>
public sealed partial class FeedbackProcessor(
    AssessmentDbContext db, TaskCatalog tasks, IFeedbackModel model, TimeProvider time, ILogger<FeedbackProcessor> logger)
{
    /// <summary>Gives the oldest pending answer its feedback; false if none was waiting.</summary>
    public async Task<bool> ProcessNextAsync(CancellationToken cancellationToken)
    {
        var next = await db.Submissions
            .Where(s => s.Status == SubmissionStatus.Pending)
            .OrderBy(s => s.CreatedAt)
            .FirstOrDefaultAsync(cancellationToken);
        if (next is null)
        {
            return false;
        }

        next.Status = SubmissionStatus.Working;
        await db.SaveChangesAsync(cancellationToken);

        try
        {
            var task = tasks.Find(next.TaskId) ?? throw new InvalidOperationException($"unknown task {next.TaskId}");
            var result = await model.GetFeedbackAsync(task.Json, next.Answer, cancellationToken);
            next.Status = result.Feedback is null ? SubmissionStatus.Failed : SubmissionStatus.Ready;
            next.FeedbackJson = result.Feedback?.GetRawText();
            next.Problems = [.. result.Problems];
            next.Fixes = [.. result.Fixes];
        }
        catch (Exception error) when (error is HttpRequestException or JsonException or InvalidOperationException
                                          || (error is TaskCanceledException && !cancellationToken.IsCancellationRequested))
        {
            LogModelFailed(logger, error, next.Id);
            next.Status = SubmissionStatus.Failed;
        }

        next.CompletedAt = time.GetUtcNow();
        await db.SaveChangesAsync(CancellationToken.None);
        return true;
    }

    /// <summary>After a restart, answers the model was working on are queued again.</summary>
    public Task<int> RequeueUnfinishedAsync(CancellationToken cancellationToken) =>
        db.Submissions.Where(s => s.Status == SubmissionStatus.Working)
            .ExecuteUpdateAsync(u => u.SetProperty(s => s.Status, SubmissionStatus.Pending), cancellationToken);

    [LoggerMessage(Level = LogLevel.Warning, Message = "No feedback for submission {SubmissionId}")]
    private static partial void LogModelFailed(ILogger logger, Exception error, Guid submissionId);
}

/// <summary>Runs the queue in the background, one answer at a time (the model does one at a time).</summary>
public sealed class FeedbackWorker(IServiceScopeFactory scopes, IOptions<SchreibenOptions> options) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!options.Value.RunWorker)
        {
            return;
        }

        await using (var scope = scopes.CreateAsyncScope())
        {
            await scope.ServiceProvider.GetRequiredService<FeedbackProcessor>().RequeueUnfinishedAsync(stoppingToken);
        }

        while (!stoppingToken.IsCancellationRequested)
        {
            bool worked;
            await using (var scope = scopes.CreateAsyncScope())
            {
                worked = await scope.ServiceProvider.GetRequiredService<FeedbackProcessor>().ProcessNextAsync(stoppingToken);
            }

            if (!worked)
            {
                await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
            }
        }
    }
}
