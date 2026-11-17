using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace DeutschShikhi.Content.Api.Data;

/// <summary>The Content service's own database: vocabulary today, grammar and lessons later.</summary>
public sealed class ContentDbContext(DbContextOptions<ContentDbContext> options) : DbContext(options)
{
    public DbSet<VocabularyEntry> Vocabulary => Set<VocabularyEntry>();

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
    }
}

/// <summary>Lets <c>dotnet ef</c> build the model without Aspire supplying a connection string.</summary>
internal sealed class DesignTimeContentDbContextFactory : IDesignTimeDbContextFactory<ContentDbContext>
{
    public ContentDbContext CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<ContentDbContext>().UseNpgsql("Host=localhost").Options);
}
