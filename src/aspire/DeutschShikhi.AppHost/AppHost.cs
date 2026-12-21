using DeutschShikhi.Common;

var builder = DistributedApplication.CreateBuilder(args);

// ---------- Infrastructure (containers) ----------
var postgres = builder.AddPostgres("postgres")
    .WithDataVolume()
    .WithLifetime(ContainerLifetime.Persistent);

var redis = builder.AddRedis("redis")
    .WithLifetime(ContainerLifetime.Persistent);

var messaging = builder.AddRabbitMQ("messaging")
    .WithManagementPlugin()
    .WithDataVolume()
    .WithLifetime(ContainerLifetime.Persistent);

// Azure Blob Storage for audio and images; Azurite emulates it locally.
var blobs = builder.AddAzureStorage("storage")
    .RunAsEmulator(emulator => emulator
        .WithDataVolume()
        .WithLifetime(ContainerLifetime.Persistent))
    .AddBlobs("blobs");

// ---------- Services (one database each) ----------
var identity = AddService<Projects.DeutschShikhi_Identity_Api>(ServiceNames.Identity);
// In Development the Content service imports content-samples (vocabulary, grammar, reading, listening, speaking, mock exams) on startup.
var contentSamples = Path.GetFullPath(Path.Combine(builder.AppHostDirectory, "../../../content-samples"));
var content = AddService<Projects.DeutschShikhi_Content_Api>(ServiceNames.Content)
    .WithReference(redis).WaitFor(redis)
    .WithEnvironment("Content__SeedDirectory", Path.Combine(contentSamples, "vocabulary"))
    .WithEnvironment("Content__LessonsDirectory", contentSamples);
// Schreiben feedback: the fine-tuned model runs on this Mac with MLX (ml/schreiben-feedback/local_model.py).
// It needs `pip install -r requirements-mlx.txt` and `python local_model.py prepare` once; without it,
// answers are still accepted but end as "failed" until the model is there.
var schreibenDirectory = Path.GetFullPath(Path.Combine(builder.AppHostDirectory, "../../../ml/schreiben-feedback"));
var schreibenModel = builder.AddExecutable(
        "schreiben-model", Path.Combine(schreibenDirectory, ".venv/bin/python"), schreibenDirectory, "local_model.py", "serve")
    .WithHttpEndpoint(env: "PORT")
    .WithHttpHealthCheck("/health");
var assessment = AddService<Projects.DeutschShikhi_Assessment_Api>(ServiceNames.Assessment)
    .WithReference(identity)
    .WithEnvironment("Schreiben__TasksDirectory", Path.Combine(schreibenDirectory, "tasks"))
    .WithEnvironment("Schreiben__ModelAddress", schreibenModel.GetEndpoint("http"));
// Learning validates access tokens with Identity's public keys, found through service discovery.
var learning = AddService<Projects.DeutschShikhi_Learning_Api>(ServiceNames.Learning)
    .WithReference(identity);
var media = AddService<Projects.DeutschShikhi_Media_Api>(ServiceNames.Media)
    .WithReference(blobs).WaitFor(blobs);
var notification = AddService<Projects.DeutschShikhi_Notification_Api>(ServiceNames.Notification);

// ---------- Gateway: the only backend entry point for the browser ----------
var gateway = builder.AddProject<Projects.DeutschShikhi_Gateway>(ServiceNames.Gateway)
    .WithReference(identity)
    .WithReference(content)
    .WithReference(assessment)
    .WithReference(learning)
    .WithReference(media)
    .WithReference(notification)
    .WithExternalHttpEndpoints();

// ---------- Angular apps (one Nx workspace in /web) ----------
const string webDirectory = "../../../web";

// Both apps share one node_modules, so install once and let both wait for it.
var webInstall = builder.AddExecutable("web-install", "npm", webDirectory, "install", "--no-audit", "--no-fund");

builder.AddJavaScriptApp("learner", webDirectory, "start:learner")
    .WithNpm(install: false)
    .WithHttpEndpoint(port: 4200, env: "PORT")
    .WithReference(gateway)
    .WaitFor(gateway)
    .WaitForCompletion(webInstall)
    .WithExternalHttpEndpoints();

builder.AddJavaScriptApp("admin", webDirectory, "start:admin")
    .WithNpm(install: false)
    .WithHttpEndpoint(port: 4300, env: "PORT")
    .WithReference(gateway)
    .WaitFor(gateway)
    .WaitForCompletion(webInstall)
    .WithExternalHttpEndpoints();

builder.Build().Run();

IResourceBuilder<ProjectResource> AddService<TProject>(string name)
    where TProject : IProjectMetadata, new()
{
    var database = postgres.AddDatabase(ServiceNames.Database(name));

    return builder.AddProject<TProject>(name)
        .WithReference(database).WaitFor(database)
        .WithReference(messaging).WaitFor(messaging);
}
