using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using DeutschShikhi.Contracts.Identity;
using DeutschShikhi.Identity.Api.Auth;
using Microsoft.AspNetCore.Mvc;
using Microsoft.IdentityModel.JsonWebTokens;
using Wolverine.Tracking;

namespace DeutschShikhi.Identity.Tests;

public sealed class AuthEndpointsTests(IdentityApiFactory factory) : IClassFixture<IdentityApiFactory>
{
    private readonly HttpClient client = factory.CreateApiClient();

    [Fact]
    public async Task Register_creates_a_learner_and_signs_them_in()
    {
        var request = AuthApi.NewLearner();

        var response = await client.RegisterAsync(request);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<AuthResponse>();
        Assert.NotNull(body);
        Assert.Equal(request.Email, body.User.Email);
        Assert.Equal("Rahim Uddin", body.User.DisplayName);
        Assert.Equal(["learner"], body.User.Roles);
        Assert.False(string.IsNullOrEmpty(body.AccessToken));

        var cookie = response.RefreshCookieHeader();
        Assert.NotNull(cookie);
        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=strict", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("path=/api/identity/auth", cookie, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Register_publishes_UserRegistered_for_other_services()
    {
        var request = AuthApi.NewLearner();
        HttpResponseMessage? response = null;

        var session = await factory.Services.TrackActivity()
            .Timeout(TimeSpan.FromSeconds(30))
            .ExecuteAndWaitAsync((Func<Wolverine.IMessageContext, Task>)(async _ => response = await client.RegisterAsync(request)));

        var registered = session.Sent.SingleMessage<UserRegistered>();
        var body = await response!.Content.ReadFromJsonAsync<AuthResponse>();
        Assert.Equal(body!.User.Id, registered.UserId);
        Assert.Equal(request.Email, registered.Email);
        Assert.Equal("bn", registered.PreferredLanguage);
    }

    [Fact]
    public async Task A_rejected_registration_publishes_nothing()
    {
        var email = AuthApi.NewEmail();
        await client.RegisterAsync(AuthApi.NewLearner(email));

        var session = await factory.Services.TrackActivity()
            .Timeout(TimeSpan.FromSeconds(10))
            .ExecuteAndWaitAsync((Func<Wolverine.IMessageContext, Task>)(_ => client.RegisterAsync(AuthApi.NewLearner(email))));

        Assert.Empty(session.Sent.MessagesOf<UserRegistered>());
    }

    [Fact]
    public async Task Access_token_carries_the_user_and_is_signed_with_the_published_key()
    {
        var response = await client.RegisterAsync(AuthApi.NewLearner());
        var body = await response.Content.ReadFromJsonAsync<AuthResponse>();
        var token = new JsonWebToken(body!.AccessToken);

        Assert.Equal("RS256", token.Alg);
        Assert.Equal(body.User.Id.ToString(), token.Subject);
        Assert.Equal("deutsch-shikhi", Assert.Single(token.Audiences));
        Assert.Equal("learner", token.GetClaim("role").Value);

        using var jwks = JsonDocument.Parse(await client.GetStringAsync(new Uri("/api/identity/.well-known/jwks.json", UriKind.Relative)));
        var key = Assert.Single(jwks.RootElement.GetProperty("keys").EnumerateArray().ToList());
        Assert.Equal(token.Kid, key.GetProperty("kid").GetString());
        Assert.False(key.TryGetProperty("d", out _), "The JWKS must never contain the private key.");
    }

    [Fact]
    public async Task Discovery_document_tells_other_services_the_issuer_and_key_location()
    {
        using var discovery = JsonDocument.Parse(await client.GetStringAsync(
            new Uri("/api/identity/.well-known/openid-configuration", UriKind.Relative)));
        var root = discovery.RootElement;

        Assert.Equal("deutsch-shikhi-identity", root.GetProperty("issuer").GetString());
        var jwksUri = new Uri(root.GetProperty("jwks_uri").GetString()!);
        Assert.Equal("/api/identity/.well-known/jwks.json", jwksUri.AbsolutePath);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync(new Uri(jwksUri.AbsolutePath, UriKind.Relative))).StatusCode);
    }

    [Fact]
    public async Task Register_rejects_an_email_that_is_already_used()
    {
        var email = AuthApi.NewEmail();
        await client.RegisterAsync(AuthApi.NewLearner(email));

        var response = await client.RegisterAsync(AuthApi.NewLearner(email.ToUpperInvariant()));

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    }

    [Theory]
    [InlineData("not-an-email", AuthApi.Password, "Email")]
    [InlineData("ok@example.com", "short", "Password")]
    public async Task Register_rejects_invalid_input(string email, string password, string field)
    {
        var response = await client.RegisterAsync(AuthApi.NewLearner() with { Email = email, Password = password });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>();
        Assert.Contains(problem!.Errors.Keys, key => key.Equals(field, StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public async Task Login_succeeds_with_the_right_password_only()
    {
        var learner = AuthApi.NewLearner();
        await client.RegisterAsync(learner);

        var wrong = await client.LoginAsync(learner.Email, "falsches-passwort");
        var unknown = await client.LoginAsync(AuthApi.NewEmail(), AuthApi.Password);
        var right = await client.LoginAsync(learner.Email, AuthApi.Password);

        Assert.Equal(HttpStatusCode.Unauthorized, wrong.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, unknown.StatusCode);
        Assert.Equal(HttpStatusCode.OK, right.StatusCode);
        Assert.NotNull(right.RefreshCookie());
    }

    [Fact]
    public async Task Login_locks_the_account_after_five_wrong_passwords()
    {
        var learner = AuthApi.NewLearner();
        await client.RegisterAsync(learner);

        for (var i = 0; i < 5; i++)
        {
            await client.LoginAsync(learner.Email, "falsches-passwort");
        }

        var response = await client.LoginAsync(learner.Email, AuthApi.Password);

        Assert.Equal(HttpStatusCode.TooManyRequests, response.StatusCode);
    }

    [Fact]
    public async Task Me_needs_a_valid_access_token()
    {
        var registered = await client.RegisterAsync(AuthApi.NewLearner());
        var body = await registered.Content.ReadFromJsonAsync<AuthResponse>();

        var anonymous = await client.MeAsync(accessToken: null);
        var forged = await client.MeAsync(body!.AccessToken[..^4] + "AAAA");
        var signedIn = await client.MeAsync(body.AccessToken);

        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, forged.StatusCode);
        Assert.Equal(HttpStatusCode.OK, signedIn.StatusCode);
        var profile = await signedIn.Content.ReadFromJsonAsync<UserProfile>();
        Assert.Equal(body.User.Id, profile!.Id);
    }

    [Fact]
    public async Task Refresh_swaps_the_cookie_for_a_new_one()
    {
        var registered = await client.RegisterAsync(AuthApi.NewLearner());
        var first = registered.RefreshCookie();

        var refreshed = await client.RefreshAsync(first);

        Assert.Equal(HttpStatusCode.OK, refreshed.StatusCode);
        var second = refreshed.RefreshCookie();
        Assert.NotNull(second);
        Assert.NotEqual(first, second);
        var body = await refreshed.Content.ReadFromJsonAsync<AuthResponse>();
        Assert.Equal(HttpStatusCode.OK, (await client.MeAsync(body!.AccessToken)).StatusCode);
    }

    [Fact]
    public async Task Reusing_an_old_refresh_token_ends_the_whole_session()
    {
        var registered = await client.RegisterAsync(AuthApi.NewLearner());
        var stolen = registered.RefreshCookie();
        var current = (await client.RefreshAsync(stolen)).RefreshCookie();

        var replay = await client.RefreshAsync(stolen);
        var afterReplay = await client.RefreshAsync(current);

        Assert.Equal(HttpStatusCode.Unauthorized, replay.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, afterReplay.StatusCode);
    }

    [Fact]
    public async Task Refresh_without_a_cookie_is_rejected()
    {
        var response = await client.RefreshAsync(refreshToken: null);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Logout_revokes_the_refresh_token_and_clears_the_cookie()
    {
        var registered = await client.RegisterAsync(AuthApi.NewLearner());
        var token = registered.RefreshCookie();

        var logout = await client.LogoutAsync(token);
        var refresh = await client.RefreshAsync(token);

        Assert.Equal(HttpStatusCode.NoContent, logout.StatusCode);
        Assert.Null(logout.RefreshCookie());
        Assert.NotNull(logout.RefreshCookieHeader());
        Assert.Equal(HttpStatusCode.Unauthorized, refresh.StatusCode);
    }

    [Fact]
    public async Task Problem_responses_use_the_problem_details_format()
    {
        var response = await client.LoginAsync(AuthApi.NewEmail(), AuthApi.Password);

        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.Equal("Email or password is incorrect.", problem!.Detail);
    }
}
