using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace DeutschShikhi.Content.Api.Data;

/// <summary>The Content service's own database: vocabulary, grammar, listening and reading lessons.</summary>
public sealed class ContentDbContext(DbContextOptions<ContentDbContext> options) : DbContext(options)
{
    public DbSet<VocabularyEntry> Vocabulary => Set<VocabularyEntry>();

    public DbSet<Lesson> Lessons => Set<Lesson>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<VocabularyEntry>(entry =>
        {
            entry.ToTable("vocabulary");
            entry.Property(e => e.Level).HasMaxLength(2);
            entry.Property(e => e.Topic).HasMaxLength(80);
            entry.Property(e => e.Word).HasMaxLength(200);
            entry.Property(e => e.Article).HasMaxLength(3);
            entry.Property(e => e.Plural).HasMaxLength(200);
            entry.Property(e => e.PartOfSpeech).HasMaxLength(20);
            entry.Property(e => e.ContentHash).HasMaxLength(64);

            // The natural key: one entry per word and part of speech across all levels.
            entry.HasIndex(e => new { e.Word, e.PartOfSpeech }).IsUnique();
            entry.HasIndex(e => new { e.Level, e.SortOrder });

            // Examples, verb forms and source are only ever read with their entry: one jsonb column each.
            entry.OwnsMany(e => e.Examples, examples => examples.ToJson());
            entry.OwnsOne(e => e.Verb, verb =>
            {
                verb.ToJson();
                verb.OwnsOne(v => v.Praesens);
            });
            entry.OwnsOne(e => e.Source, source => source.ToJson());
        });

        modelBuilder.Entity<Lesson>(lesson =>
        {
            lesson.ToTable("lessons");
            lesson.Property(l => l.Kind).HasMaxLength(20);
            lesson.Property(l => l.Level).HasMaxLength(2);
            lesson.Property(l => l.Slug).HasMaxLength(80);
            lesson.Property(l => l.TitleEn).HasMaxLength(200);
            lesson.Property(l => l.TitleBn).HasMaxLength(200);
            lesson.Property(l => l.SummaryEn).HasMaxLength(500);
            lesson.Property(l => l.SummaryBn).HasMaxLength(500);
            lesson.Property(l => l.Body).HasColumnType("jsonb");
            lesson.Property(l => l.ContentHash).HasMaxLength(64);

            lesson.HasIndex(l => new { l.Kind, l.Slug }).IsUnique();
            lesson.HasIndex(l => new { l.Kind, l.Level, l.SortOrder });
        });
    }
}

/// <summary>Lets <c>dotnet ef</c> build the model without Aspire supplying a connection string.</summary>
internal sealed class DesignTimeContentDbContextFactory : IDesignTimeDbContextFactory<ContentDbContext>
{
    public ContentDbContext CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<ContentDbContext>().UseNpgsql("Host=localhost").Options);
}
