using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();

builder.Services.AddReverseProxy()
    .LoadFromConfig(builder.Configuration.GetSection("ReverseProxy"))
    .AddServiceDiscoveryDestinationResolver();

// Fixed-window budgets per client IP: a general one for all API traffic and a much
// smaller one for register/login/refresh, which slows down password guessing.
// Stricter limits for other routes (e.g. submissions) arrive with those features.
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("per-ip", context => PerIp(context, "RateLimiting:PermitPerMinute", 300));
    options.AddPolicy("auth-per-ip", context => PerIp(context, "RateLimiting:AuthPermitPerMinute", 20));
});

RateLimitPartition<string> PerIp(HttpContext context, string setting, int fallback) =>
    RateLimitPartition.GetFixedWindowLimiter(
        $"{setting}:{context.Connection.RemoteIpAddress}",
        _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = builder.Configuration.GetValue(setting, fallback),
            Window = TimeSpan.FromMinutes(1),
        });

var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
builder.Services.AddCors(options => options.AddDefaultPolicy(policy => policy
    .WithOrigins(allowedOrigins)
    .AllowAnyHeader()
    .AllowAnyMethod()
    .AllowCredentials()));

var app = builder.Build();

app.UseCors();
app.UseRateLimiter();

app.MapDefaultEndpoints();
app.MapReverseProxy();

app.Run();
