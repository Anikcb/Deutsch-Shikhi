using DeutschShikhi.Common;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.AddApiDefaults();
builder.AddNpgsqlDataSource(ServiceNames.Database(ServiceNames.Media));
builder.AddAzureBlobServiceClient("blobs");

var app = builder.Build();

app.UseApiDefaults(ServiceNames.Media);
app.MapDefaultEndpoints();

app.Run();
