using System.Net.Http.Headers;
using System.Net.Http.Json;
using DeutschShikhi.Identity.Api.Auth;

namespace DeutschShikhi.Identity.Tests;

/// <summary>Small helpers that call the auth endpoints the way the browser does.</summary>
internal static class AuthApi
{
    public const string Password = "sicher-lernen-2026";

    public static string NewEmail() => $"learner-{Guid.NewGuid():N}@example.com";

    public static RegisterRequest NewLearner(string? email = null) =>
        new(email ?? NewEmail(), Password, "Rahim Uddin", "bn", "ausbildung", "A1");

    public static Task<HttpResponseMessage> RegisterAsync(this HttpClient client, RegisterRequest request) =>
        client.PostAsJsonAsync("/api/identity/auth/register", request);

    public static Task<HttpResponseMessage> LoginAsync(this HttpClient client, string email, string password) =>
        client.PostAsJsonAsync("/api/identity/auth/login", new LoginRequest(email, password));

    public static Task<HttpResponseMessage> RefreshAsync(this HttpClient client, string? refreshToken) =>
        client.SendAsync(WithCookie(HttpMethod.Post, "/api/identity/auth/refresh", refreshToken));

    public static Task<HttpResponseMessage> LogoutAsync(this HttpClient client, string? refreshToken) =>
        client.SendAsync(WithCookie(HttpMethod.Post, "/api/identity/auth/logout", refreshToken));

    public static Task<HttpResponseMessage> MeAsync(this HttpClient client, string? accessToken)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/identity/me");
        if (accessToken is not null)
        {
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        }

        return client.SendAsync(request);
    }

    /// <summary>The refresh token from the response's Set-Cookie header, or null if none was set.</summary>
    public static string? RefreshCookie(this HttpResponseMessage response) =>
        RefreshCookieHeader(response)?.Split(';')[0].Split('=', 2)[1] is { Length: > 0 } value ? value : null;

    public static string? RefreshCookieHeader(this HttpResponseMessage response) =>
        response.Headers.TryGetValues("Set-Cookie", out var values)
            ? values.FirstOrDefault(v => v.StartsWith(AuthEndpoints.RefreshCookieName + "=", StringComparison.Ordinal))
            : null;

    private static HttpRequestMessage WithCookie(HttpMethod method, string url, string? refreshToken)
    {
        var request = new HttpRequestMessage(method, url);
        if (refreshToken is not null)
        {
            request.Headers.Add("Cookie", $"{AuthEndpoints.RefreshCookieName}={refreshToken}");
        }

        return request;
    }
}
