using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using Wolverine.EntityFrameworkCore;

namespace DeutschShikhi.Identity.Api.Data;

/// <summary>The Identity service's own database: users, roles and refresh tokens.</summary>
public sealed class AuthDbContext(DbContextOptions<AuthDbContext> options)
    : IdentityDbContext<AppUser, IdentityRole<Guid>, Guid>(options)
{
    public const string WolverineSchema = "wolverine";

    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        builder.Entity<AppUser>(user =>
        {
            user.Property(u => u.DisplayName).HasMaxLength(100);
            user.Property(u => u.PreferredLanguage).HasMaxLength(5);
            user.Property(u => u.Goal).HasMaxLength(40);
            user.Property(u => u.StartLevel).HasMaxLength(2);
        });

        builder.Entity<RefreshToken>(token =>
        {
            token.Property(t => t.TokenHash).HasMaxLength(64);
            token.HasIndex(t => t.TokenHash).IsUnique();
            token.HasIndex(t => t.FamilyId);
            token.HasOne<AppUser>().WithMany().HasForeignKey(t => t.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        // Wolverine's outbox tables, so an event is saved in the same transaction as the data.
        // Wolverine creates these tables itself at startup, so migrations leave them out.
        builder.MapWolverineEnvelopeStorage(WolverineSchema);
        foreach (var entity in builder.Model.GetEntityTypes().Where(e => e.GetSchema() == WolverineSchema))
        {
            builder.Entity(entity.ClrType).ToTable(t => t.ExcludeFromMigrations());
        }

        // Fixed ids and stamps keep the seed stable, so migrations don't rewrite it each time.
        builder.Entity<IdentityRole<Guid>>().HasData(
            Role(RoleNames.Learner, "0b6f5c3e-5a4e-4f0e-9d0a-1f1d2a3b4c01"),
            Role(RoleNames.Teacher, "0b6f5c3e-5a4e-4f0e-9d0a-1f1d2a3b4c02"),
            Role(RoleNames.Admin, "0b6f5c3e-5a4e-4f0e-9d0a-1f1d2a3b4c03"));
    }

    private static IdentityRole<Guid> Role(string name, string id) => new()
    {
        Id = Guid.Parse(id),
        Name = name,
        NormalizedName = name.ToUpperInvariant(),
        ConcurrencyStamp = id,
    };
}

/// <summary>Lets <c>dotnet ef</c> build the model without Aspire supplying a connection string.</summary>
internal sealed class DesignTimeAuthDbContextFactory : IDesignTimeDbContextFactory<AuthDbContext>
{
    public AuthDbContext CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<AuthDbContext>().UseNpgsql("Host=localhost").Options);
}
