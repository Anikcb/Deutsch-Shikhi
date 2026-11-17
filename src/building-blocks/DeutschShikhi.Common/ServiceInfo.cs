using System.Reflection;

namespace DeutschShikhi.Common;

/// <summary>Basic identity of a running service, returned by <c>GET /api/{service}/info</c>.</summary>
public sealed record ServiceInfo(string Service, string Version, string Environment)
{
    public static string CurrentVersion { get; } =
        Assembly.GetEntryAssembly()?.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion
        ?? "0.0.0";
}
