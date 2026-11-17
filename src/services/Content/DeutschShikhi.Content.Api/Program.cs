using DeutschShikhi.Common;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.AddApiDefaults();
builder.AddNpgsqlDataSource(ServiceNames.Database(ServiceNames.Content));

var app = builder.Build();

app.UseApiDefaults(ServiceNames.Content);
app.MapDefaultEndpoints();

app.Run();
