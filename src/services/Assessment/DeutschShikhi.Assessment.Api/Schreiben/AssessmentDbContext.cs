using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace DeutschShikhi.Assessment.Api.Schreiben;

/// <summary>One learner answer to a writing task, and the model's feedback once it is ready.</summary>
public sealed class Submission
{
    public Guid Id { get; set; }

    public Guid UserId { get; set; }

    public required string TaskId { get; set; }

    public required string Answer { get; set; }

    public SubmissionStatus Status { get; set; }

    /// <summary>The feedback JSON (jsonb), set when <see cref="Status"/> is Ready.</summary>
    public string? FeedbackJson { get; set; }

    public string[] Problems { get; set; } = [];

    public string[] Fixes { get; set; } = [];

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset? CompletedAt { get; set; }
}

/// <summary>The Assessment service's own database.</summary>
public sealed class AssessmentDbContext(DbContextOptions<AssessmentDbContext> options) : DbContext(options)
{
    public DbSet<Submission> Submissions => Set<Submission>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Submission>(s =>
        {
            s.ToTable("schreiben_submission");
            s.Property(x => x.TaskId).HasMaxLength(40);
            s.Property(x => x.Answer).HasMaxLength(SubmitRequest.MaxAnswerLength);
            s.Property(x => x.Status).HasConversion<string>().HasMaxLength(10);
            s.Property(x => x.FeedbackJson).HasColumnType("jsonb");
            s.HasIndex(x => new { x.UserId, x.CreatedAt });
            s.HasIndex(x => new { x.Status, x.CreatedAt });
        });
    }
}

/// <summary>Lets <c>dotnet ef</c> build the model without Aspire supplying a connection string.</summary>
internal sealed class DesignTimeAssessmentDbContextFactory : IDesignTimeDbContextFactory<AssessmentDbContext>
{
    public AssessmentDbContext CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<AssessmentDbContext>().UseNpgsql("Host=localhost").Options);
}
