using DeutschShikhi.Common;
using DeutschShikhi.Contracts;
using Wolverine;
using Wolverine.Postgresql;
using Wolverine.RabbitMQ;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.AddApiDefaults();

var databaseName = ServiceNames.Database(ServiceNames.Notification);
builder.AddNpgsqlDataSource(databaseName);

// Events arrive through RabbitMQ. The durable inbox stores each message in Postgres before it
// is handled, so nothing is lost if the service stops halfway; duplicates are skipped.
const string UserRegisteredQueue = "notification.user-registered";
builder.Host.UseWolverine(options =>
{
    options.PersistMessagesWithPostgresql(builder.Configuration.GetConnectionString(databaseName)!, "wolverine");
    options.UseRabbitMq(new Uri(builder.Configuration.GetConnectionString("messaging")!))
        .AutoProvision()
        .BindExchange(Exchanges.UserRegistered, ExchangeType.Fanout)
        .ToQueue(UserRegisteredQueue);
    options.ListenToRabbitQueue(UserRegisteredQueue).UseDurableInbox();
});

var app = builder.Build();

app.UseApiDefaults(ServiceNames.Notification);
app.MapDefaultEndpoints();

await app.RunAsync();
