using System.Security.Claims;
using System.Text.Json;
using DeutschShikhi.Common;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace DeutschShikhi.Assessment.Api.Schreiben;

/// <summary>
/// Schreiben practice: the writing tasks (public) and a learner's answers with AI feedback (signed in).
/// Feedback takes up to a minute, so an answer is queued (202) and the app asks again until it is ready.
/// </summary>
public static class SchreibenEndpoints
{
    public static IEndpointRouteBuilder MapSchreibenEndpoints(this IEndpointRouteBuilder app)
    {
        var schreiben = app.MapGroup("/api/assessment/schreiben").WithTags("Schreiben");
        schreiben.MapGet("/tasks", GetTasks).WithName("GetSchreibenTasks");
        schreiben.MapGet("/tasks/{id}", GetTask).WithName("GetSchreibenTask");

        var submissions = schreiben.MapGroup("/submissions").RequireAuthorization();
        submissions.MapPost("/", Submit).WithName("SubmitSchreiben");
        submissions.MapGet("/", ListSubmissions).WithName("ListSchreibenSubmissions");
        submissions.MapGet("/{id:guid}", GetSubmission).WithName("GetSchreibenSubmission");
        return app;
    }

    private static Ok<List<TaskSummary>> GetTasks(TaskCatalog catalog, string? level) =>
        TypedResults.Ok(catalog.All
            .Select(t => t.Detail)
            .Where(t => level is null || t.Level == level)
            .Select(t => new TaskSummary(t.Id, t.Level, t.Kind, t.Register, t.Situation, t.Points.Count, t.Words))
            .ToList());

    private static Results<Ok<TaskDetail>, NotFound> GetTask(TaskCatalog catalog, string id) =>
        catalog.Find(id) is { } task ? TypedResults.Ok(task.Detail) : TypedResults.NotFound();

    private static async Task<Results<Accepted<SubmissionDto>, NotFound, ProblemHttpResult>> Submit(
        SubmitRequest request,
        ClaimsPrincipal user,
        AssessmentDbContext db,
        TaskCatalog catalog,
        IOptions<SchreibenOptions> options,
        TimeProvider time,
        CancellationToken cancellationToken)
    {
        if (catalog.Find(request.TaskId) is null)
        {
            return TypedResults.NotFound();
        }

        var userId = UserId(user);
        var now = time.GetUtcNow();
        var mine = db.Submissions.Where(s => s.UserId == userId);
        if (await mine.AnyAsync(s => s.Status == SubmissionStatus.Pending || s.Status == SubmissionStatus.Working, cancellationToken))
        {
            return TypedResults.Problem("Your previous answer is still being checked.", statusCode: StatusCodes.Status409Conflict);
        }

        var since = now.AddDays(-1);
        if (await mine.CountAsync(s => s.CreatedAt >= since && s.Status != SubmissionStatus.Failed, cancellationToken)
            >= options.Value.DailyLimit)
        {
            return TypedResults.Problem($"At most {options.Value.DailyLimit} answers a day.", statusCode: StatusCodes.Status429TooManyRequests);
        }

        var submission = new Submission
        {
            Id = Guid.CreateVersion7(),
            UserId = userId,
            TaskId = request.TaskId,
            Answer = request.Answer.Trim(),
            Status = SubmissionStatus.Pending,
            CreatedAt = now,
        };
        db.Submissions.Add(submission);
        await db.SaveChangesAsync(cancellationToken);
        return TypedResults.Accepted($"/api/assessment/schreiben/submissions/{submission.Id}", ToDto(submission));
    }

    private static async Task<Ok<List<SubmissionDto>>> ListSubmissions(
        ClaimsPrincipal user, AssessmentDbContext db, string? taskId, CancellationToken cancellationToken)
    {
        var userId = UserId(user);
        var query = db.Submissions.AsNoTracking().Where(s => s.UserId == userId);
        if (taskId is not null)
        {
            query = query.Where(s => s.TaskId == taskId);
        }

        var list = await query.OrderByDescending(s => s.CreatedAt).Take(50).ToListAsync(cancellationToken);
        return TypedResults.Ok(list.Select(ToDto).ToList());
    }

    private static async Task<Results<Ok<SubmissionDto>, NotFound>> GetSubmission(
        Guid id, ClaimsPrincipal user, AssessmentDbContext db, CancellationToken cancellationToken)
    {
        var userId = UserId(user);
        var submission = await db.Submissions.AsNoTracking()
            .FirstOrDefaultAsync(s => s.Id == id && s.UserId == userId, cancellationToken);
        return submission is null ? TypedResults.NotFound() : TypedResults.Ok(ToDto(submission));
    }

    private static SubmissionDto ToDto(Submission s) => new(
        s.Id,
        s.TaskId,
        s.Answer,
        s.Status,
        s.FeedbackJson is null ? null : JsonDocument.Parse(s.FeedbackJson).RootElement.Clone(),
        s.Problems,
        s.CreatedAt,
        s.CompletedAt);

    private static Guid UserId(ClaimsPrincipal user) =>
        Guid.Parse(user.FindFirstValue(IdentityAuthentication.UserIdClaim)
            ?? throw new InvalidOperationException("Authenticated user without a 'sub' claim."));
}
