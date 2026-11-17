using DeutschShikhi.Common;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.AddApiDefaults();
builder.AddNpgsqlDataSource(ServiceNames.Database(ServiceNames.Notification));

var app = builder.Build();

app.UseApiDefaults(ServiceNames.Notification);
app.MapDefaultEndpoints();

app.Run();
