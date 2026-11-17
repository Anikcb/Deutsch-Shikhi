using DeutschShikhi.Common;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.AddApiDefaults();
builder.AddNpgsqlDataSource(ServiceNames.Database(ServiceNames.Learning));

var app = builder.Build();

app.UseApiDefaults(ServiceNames.Learning);
app.MapDefaultEndpoints();

app.Run();
