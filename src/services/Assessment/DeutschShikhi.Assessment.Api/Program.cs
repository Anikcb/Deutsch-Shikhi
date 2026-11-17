using DeutschShikhi.Common;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.AddApiDefaults();
builder.AddNpgsqlDataSource(ServiceNames.Database(ServiceNames.Assessment));

var app = builder.Build();

app.UseApiDefaults(ServiceNames.Assessment);
app.MapDefaultEndpoints();

app.Run();
