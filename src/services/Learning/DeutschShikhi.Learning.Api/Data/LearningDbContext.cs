using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace DeutschShikhi.Learning.Api.Data;

/// <summary>
/// Where a learner stands with one word. Words are identified like in the Content service, by
/// word and part of speech (the Content id is kept too when the app knows it).
/// </summary>
public sealed class CardProgress
{
    public Guid Id { get; set; }

    public Guid UserId { get; set; }

    public required string Level { get; set; }

    public required string Word { get; set; }

    public required string PartOfSpeech { get; set; }

    public Guid? VocabularyId { get; set; }

    /// <summary>When the card is next due.</summary>
    public DateTimeOffset DueAt { get; set; }

    /// <summary>Current interval in days; 0 while the word is still being learned.</summary>
    public int IntervalDays { get; set; }

    /// <summary>How often the word has been reviewed.</summary>
    public int Reps { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }
}

/// <summary>One review as it happened; the dashboard counts these (reviews per day, streak).</summary>
public sealed class ReviewLog
{
    public long Id { get; set; }

    public Guid UserId { get; set; }

    public required string Level { get; set; }

    public required string Word { get; set; }

    public required string PartOfSpeech { get; set; }

    /// <summary>again, hard, good or easy.</summary>
    public required string Grade { get; set; }

    public DateTimeOffset ReviewedAt { get; set; }
}

/// <summary>
/// A mistake, a lesson result or the daily plan, as the learner app saved it. The app owns the
/// shape of <see cref="Data"/>, so it is stored as text and never read here.
/// </summary>
public sealed class StoredSyncItem
{
    public Guid UserId { get; set; }

    /// <summary>mistake, lesson or plan.</summary>
    public required string Kind { get; set; }

    public required string Key { get; set; }

    /// <summary>The learner's version number at the last change.</summary>
    public long Version { get; set; }

    public required string Data { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }
}

/// <summary>The version number of a learner's latest saved change.</summary>
public sealed class SyncVersion
{
    public Guid UserId { get; set; }

    public long Version { get; set; }
}

/// <summary>The Learning service's own database: each learner's progress and review history.</summary>
public sealed class LearningDbContext(DbContextOptions<LearningDbContext> options) : DbContext(options)
{
    public DbSet<CardProgress> Cards => Set<CardProgress>();

    public DbSet<ReviewLog> Reviews => Set<ReviewLog>();

    public DbSet<StoredSyncItem> SyncItems => Set<StoredSyncItem>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<CardProgress>(card =>
        {
            card.ToTable("card_progress");
            card.Property(c => c.Level).HasMaxLength(2);
            card.Property(c => c.Word).HasMaxLength(200);
            card.Property(c => c.PartOfSpeech).HasMaxLength(20);
            card.HasIndex(c => new { c.UserId, c.Word, c.PartOfSpeech }).IsUnique();
            card.HasIndex(c => new { c.UserId, c.DueAt });
        });

        modelBuilder.Entity<ReviewLog>(review =>
        {
            review.ToTable("review_log");
            review.Property(r => r.Level).HasMaxLength(2);
            review.Property(r => r.Word).HasMaxLength(200);
            review.Property(r => r.PartOfSpeech).HasMaxLength(20);
            review.Property(r => r.Grade).HasMaxLength(5);
            review.HasIndex(r => new { r.UserId, r.ReviewedAt });
        });

        modelBuilder.Entity<StoredSyncItem>(item =>
        {
            item.ToTable("sync_item");
            item.HasKey(i => new { i.UserId, i.Kind, i.Key });
            item.Property(i => i.Kind).HasMaxLength(10);
            item.Property(i => i.Key).HasMaxLength(1000);
            item.HasIndex(i => new { i.UserId, i.Version });
        });

        modelBuilder.Entity<SyncVersion>(version =>
        {
            version.ToTable("sync_version");
            version.HasKey(v => v.UserId);
        });
    }
}

/// <summary>Lets <c>dotnet ef</c> build the model without Aspire supplying a connection string.</summary>
internal sealed class DesignTimeLearningDbContextFactory : IDesignTimeDbContextFactory<LearningDbContext>
{
    public LearningDbContext CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<LearningDbContext>().UseNpgsql("Host=localhost").Options);
}
