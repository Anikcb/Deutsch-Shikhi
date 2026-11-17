using DeutschShikhi.Common;
using DeutschShikhi.Contracts;
using DeutschShikhi.Contracts.Identity;
using DeutschShikhi.Identity.Api.Auth;
using DeutschShikhi.Identity.Api.Data;
using DeutschShikhi.Identity.Api.Tokens;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Options;
using Wolverine;
using Wolverine.EntityFrameworkCore;
using Wolverine.Postgresql;
using Wolverine.RabbitMQ;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.AddApiDefaults();
var databaseName = ServiceNames.Database(ServiceNames.Identity);

// No automatic retries: Wolverine's outbox opens its own transaction, which retrying
// strategies do not allow.
builder.AddNpgsqlDbContext<AuthDbContext>(databaseName, settings => settings.DisableRetry = true);

// Events go out through RabbitMQ with a durable outbox: they are stored in Postgres in the
// same transaction as the account and delivered (with retries) once the transaction commits.
builder.Host.UseWolverine(options =>
{
    options.PersistMessagesWithPostgresql(
        builder.Configuration.GetConnectionString(databaseName)!, AuthDbContext.WolverineSchema);
    options.UseEntityFrameworkCoreTransactions();
    options.UseRabbitMq(new Uri(builder.Configuration.GetConnectionString("messaging")!)).AutoProvision();
    options.PublishMessage<UserRegistered>().ToRabbitExchange(Exchanges.UserRegistered);
    options.Policies.UseDurableOutboxOnAllSendingEndpoints();
});

builder.Services.AddValidation();
builder.Services.TryAddSingleton(TimeProvider.System);

// ASP.NET Core Identity without its cookie sign-in: we use it for password hashing,
// password rules, unique emails, lockout and roles, and issue our own JWTs.
builder.Services
    .AddIdentityCore<AppUser>(options =>
    {
        options.User.RequireUniqueEmail = true;
        options.User.AllowedUserNameCharacters = string.Empty; // the user name is the email
        options.Password.RequiredLength = 8;
        options.Password.RequireDigit = false;
        options.Password.RequireLowercase = false;
        options.Password.RequireUppercase = false;
        options.Password.RequireNonAlphanumeric = false;
        options.Lockout.MaxFailedAccessAttempts = 5;
        options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);
    })
    .AddRoles<IdentityRole<Guid>>()
    .AddEntityFrameworkStores<AuthDbContext>()
    .AddSignInManager();

builder.Services.Configure<JwtOptions>(builder.Configuration.GetSection(JwtOptions.Section));
builder.Services.AddSingleton<SigningKeys>();
builder.Services.AddSingleton<AccessTokenIssuer>();
builder.Services.AddScoped<RefreshTokenStore>();

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer();
builder.Services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
    .Configure<SigningKeys, IOptions<JwtOptions>>((bearer, keys, jwt) =>
    {
        bearer.MapInboundClaims = false; // keep "sub", "email", "role" as they are in the token
        bearer.TokenValidationParameters = AccessTokenIssuer.ValidationParameters(jwt.Value, keys.PublicKey);
    });
builder.Services.AddAuthorization();

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    // Development only: production applies migrations as a deployment step.
    await using var scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<AuthDbContext>().Database.MigrateAsync();
}

app.UseApiDefaults(ServiceNames.Identity);
app.UseAuthentication();
app.UseAuthorization();

app.MapAuthEndpoints();
app.MapDefaultEndpoints();

await app.RunAsync();
