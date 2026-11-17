using DeutschShikhi.Common;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.AddApiDefaults();
builder.AddNpgsqlDataSource(ServiceNames.Database(ServiceNames.Identity));

var app = builder.Build();

app.UseApiDefaults(ServiceNames.Identity);
app.MapDefaultEndpoints();

app.Run();
