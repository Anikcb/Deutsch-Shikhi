namespace DeutschShikhi.Common;

/// <summary>Resource names shared by the Aspire AppHost, the gateway and the services.</summary>
public static class ServiceNames
{
    public const string Identity = "identity";
    public const string Content = "content";
    public const string Assessment = "assessment";
    public const string Learning = "learning";
    public const string Media = "media";
    public const string Notification = "notification";
    public const string Gateway = "gateway";

    public static string Database(string service) => $"{service}db";
}
