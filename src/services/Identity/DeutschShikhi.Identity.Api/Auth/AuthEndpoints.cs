using System.Security.Claims;
using DeutschShikhi.Identity.Api.Data;
using DeutschShikhi.Identity.Api.Tokens;
using Microsoft.AspNetCore.Http.HttpResults;
using DeutschShikhi.Contracts.Identity;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Wolverine.EntityFrameworkCore;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using JwtClaims = Microsoft.IdentityModel.JsonWebTokens.JwtRegisteredClaimNames;

namespace DeutschShikhi.Identity.Api.Auth;

/// <summary>
/// Account endpoints. Flow: register or log in → short-lived access token in the body plus a
/// refresh token cookie → the browser calls refresh whenever the access token expires.
/// </summary>
public static class AuthEndpoints
{
    /// <summary>The refresh cookie is only ever sent to these endpoints, never to other APIs.</summary>
    public const string RefreshCookieName = "ds_refresh";
    public const string RefreshCookiePath = "/api/identity/auth";

    private static readonly string[] SigningAlgorithms = ["RS256"];

    // Hashing a password for unknown emails too keeps login time the same whether or not
    // the account exists, so response timing does not reveal registered emails.
    private static readonly AppUser TimingDummy = new() { DisplayName = "dummy" };
    private static readonly string TimingDummyHash = new PasswordHasher<AppUser>().HashPassword(TimingDummy, "not-a-real-password");

    public static IEndpointRouteBuilder MapAuthEndpoints(this IEndpointRouteBuilder app)
    {
        var auth = app.MapGroup(RefreshCookiePath).WithTags("Auth");

        auth.MapPost("/register", Register).WithName("Register");
        auth.MapPost("/login", Login).WithName("Login");
        auth.MapPost("/refresh", Refresh).WithName("Refresh");
        auth.MapPost("/logout", Logout).WithName("Logout");

        app.MapGet("/api/identity/me", Me).WithName("GetMe").WithTags("Auth").RequireAuthorization();

        // Minimal OpenID discovery document: other services read the issuer and the key set
        // location from here, so they can validate access tokens on their own.
        app.MapGet("/api/identity/.well-known/openid-configuration", (HttpContext http, IOptions<JwtOptions> jwt) =>
                TypedResults.Ok(new Dictionary<string, object>
                {
                    ["issuer"] = jwt.Value.Issuer,
                    ["jwks_uri"] = $"{http.Request.Scheme}://{http.Request.Host}/api/identity/.well-known/jwks.json",
                    ["id_token_signing_alg_values_supported"] = SigningAlgorithms,
                }))
            .WithName("GetOpenIdConfiguration")
            .WithTags("Auth");

        app.MapGet("/api/identity/.well-known/jwks.json", (SigningKeys keys) => TypedResults.Ok(keys.Jwks()))
            .WithName("GetJwks")
            .WithTags("Auth");

        return app;
    }

    private static async Task<Results<Created<AuthResponse>, ValidationProblem, Conflict<ProblemDetails>>> Register(
        RegisterRequest request,
        UserManager<AppUser> users,
        IUserStore<AppUser> userStore,
        IDbContextOutbox<AuthDbContext> outbox,
        AccessTokenIssuer accessTokens,
        RefreshTokenStore refreshTokens,
        TimeProvider time,
        HttpContext http,
        CancellationToken cancellationToken)
    {
        var email = request.Email.Trim();
        var user = new AppUser
        {
            Id = Guid.CreateVersion7(),
            UserName = email,
            Email = email,
            DisplayName = request.DisplayName.Trim(),
            PreferredLanguage = request.PreferredLanguage,
            Goal = request.Goal,
            StartLevel = request.StartLevel,
            CreatedAt = time.GetUtcNow(),
        };

        // The account, its role and the UserRegistered event are saved together below, so the
        // Identity store (the same scoped instance UserManager uses) must not save on its own.
        if (userStore is UserStore<AppUser, IdentityRole<Guid>, AuthDbContext, Guid> store)
        {
            store.AutoSaveChanges = false;
        }

        var created = await users.CreateAsync(user, request.Password);
        if (!created.Succeeded)
        {
            return created.Errors.Any(e => e.Code is "DuplicateEmail" or "DuplicateUserName")
                ? EmailTaken()
                : TypedResults.ValidationProblem(ToValidationErrors(created.Errors));
        }

        await users.AddToRoleAsync(user, RoleNames.Learner);
        await outbox.PublishAsync(new UserRegistered(user.Id, email, user.DisplayName, user.PreferredLanguage));

        try
        {
            await outbox.SaveChangesAndFlushMessagesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            // Two registrations with the same email at the same moment: the unique index decides.
            return EmailTaken();
        }

        var response = await SignInAsync(user, users, accessTokens, refreshTokens, http, cancellationToken);
        return TypedResults.Created("/api/identity/me", response);
    }

    private static async Task<Results<Ok<AuthResponse>, ProblemHttpResult>> Login(
        LoginRequest request,
        UserManager<AppUser> users,
        SignInManager<AppUser> signIn,
        AccessTokenIssuer accessTokens,
        RefreshTokenStore refreshTokens,
        HttpContext http,
        CancellationToken cancellationToken)
    {
        var user = await users.FindByEmailAsync(request.Email.Trim());
        if (user is null)
        {
            users.PasswordHasher.VerifyHashedPassword(TimingDummy, TimingDummyHash, request.Password);
            return WrongCredentials();
        }

        var result = await signIn.CheckPasswordSignInAsync(user, request.Password, lockoutOnFailure: true);
        if (result.IsLockedOut)
        {
            return TypedResults.Problem(
                title: "Too many attempts",
                detail: "Too many failed log-ins. Try again in 15 minutes.",
                statusCode: StatusCodes.Status429TooManyRequests);
        }

        if (!result.Succeeded)
        {
            return WrongCredentials();
        }

        return TypedResults.Ok(await SignInAsync(user, users, accessTokens, refreshTokens, http, cancellationToken));
    }

    private static async Task<Results<Ok<AuthResponse>, ProblemHttpResult>> Refresh(
        UserManager<AppUser> users,
        AccessTokenIssuer accessTokens,
        RefreshTokenStore refreshTokens,
        HttpContext http,
        CancellationToken cancellationToken)
    {
        if (!http.Request.Cookies.TryGetValue(RefreshCookieName, out var token) || string.IsNullOrEmpty(token))
        {
            return NotSignedIn();
        }

        var rotated = await refreshTokens.RotateAsync(token, cancellationToken);
        var user = rotated is null ? null : await users.FindByIdAsync(rotated.UserId.ToString());
        if (rotated is null || user is null || await users.IsLockedOutAsync(user))
        {
            ClearRefreshCookie(http);
            return NotSignedIn();
        }

        SetRefreshCookie(http, rotated.Next);
        return TypedResults.Ok(await CreateResponseAsync(user, users, accessTokens));
    }

    private static async Task<NoContent> Logout(
        RefreshTokenStore refreshTokens,
        HttpContext http,
        CancellationToken cancellationToken)
    {
        if (http.Request.Cookies.TryGetValue(RefreshCookieName, out var token) && !string.IsNullOrEmpty(token))
        {
            await refreshTokens.RevokeAsync(token, cancellationToken);
        }

        ClearRefreshCookie(http);
        return TypedResults.NoContent();
    }

    private static async Task<Results<Ok<UserProfile>, NotFound>> Me(ClaimsPrincipal principal, UserManager<AppUser> users)
    {
        var id = principal.FindFirstValue(JwtClaims.Sub);
        var user = id is null ? null : await users.FindByIdAsync(id);
        return user is null
            ? TypedResults.NotFound()
            : TypedResults.Ok(ToProfile(user, [.. await users.GetRolesAsync(user)]));
    }

    private static async Task<AuthResponse> SignInAsync(
        AppUser user,
        UserManager<AppUser> users,
        AccessTokenIssuer accessTokens,
        RefreshTokenStore refreshTokens,
        HttpContext http,
        CancellationToken cancellationToken)
    {
        SetRefreshCookie(http, await refreshTokens.IssueAsync(user.Id, cancellationToken));
        return await CreateResponseAsync(user, users, accessTokens);
    }

    private static async Task<AuthResponse> CreateResponseAsync(
        AppUser user,
        UserManager<AppUser> users,
        AccessTokenIssuer accessTokens)
    {
        string[] roles = [.. await users.GetRolesAsync(user)];
        var access = accessTokens.Issue(user, roles);
        return new AuthResponse(access.Token, access.ExpiresAt, ToProfile(user, roles));
    }

    private static UserProfile ToProfile(AppUser user, IReadOnlyCollection<string> roles) =>
        new(user.Id, user.Email ?? string.Empty, user.DisplayName, user.PreferredLanguage, user.Goal, user.StartLevel, roles);

    private static void SetRefreshCookie(HttpContext http, IssuedRefreshToken token) =>
        http.Response.Cookies.Append(RefreshCookieName, token.Token, CookieOptions(http, token.ExpiresAt));

    private static void ClearRefreshCookie(HttpContext http) =>
        http.Response.Cookies.Delete(RefreshCookieName, CookieOptions(http, expires: null));

    private static CookieOptions CookieOptions(HttpContext http, DateTimeOffset? expires) => new()
    {
        HttpOnly = true,
        // Plain http is only allowed on a developer machine; everywhere else the cookie needs HTTPS.
        Secure = http.Request.IsHttps || !http.RequestServices.GetRequiredService<IHostEnvironment>().IsDevelopment(),
        SameSite = SameSiteMode.Strict,
        Path = RefreshCookiePath,
        Expires = expires,
        IsEssential = true,
    };

    private static Dictionary<string, string[]> ToValidationErrors(IEnumerable<IdentityError> errors) =>
        errors
            .GroupBy(e => e.Code.StartsWith("Password", StringComparison.Ordinal) ? "password"
                : e.Code.Contains("Email", StringComparison.Ordinal) || e.Code.Contains("UserName", StringComparison.Ordinal) ? "email"
                : string.Empty)
            .ToDictionary(g => g.Key, g => g.Select(e => e.Description).ToArray());

    private static Conflict<ProblemDetails> EmailTaken() => TypedResults.Conflict(new ProblemDetails
    {
        Title = "Email already registered",
        Detail = "An account with this email already exists. Log in instead.",
        Status = StatusCodes.Status409Conflict,
    });

    private static ProblemHttpResult WrongCredentials() => TypedResults.Problem(
        title: "Log-in failed",
        detail: "Email or password is incorrect.",
        statusCode: StatusCodes.Status401Unauthorized);

    private static ProblemHttpResult NotSignedIn() => TypedResults.Problem(
        title: "Not signed in",
        detail: "Your session has ended. Please log in again.",
        statusCode: StatusCodes.Status401Unauthorized);
}
