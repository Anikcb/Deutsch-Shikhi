using System.Text.Json;
using Microsoft.Extensions.Options;

namespace DeutschShikhi.Assessment.Api.Schreiben;

public sealed class SchreibenOptions
{
    /// <summary>Folder with the writing tasks (ml/schreiben-feedback/tasks/*.json).</summary>
    public string TasksDirectory { get; set; } = "";

    /// <summary>Base address of the feedback model server (local_model.py serve).</summary>
    public string ModelAddress { get; set; } = "http://schreiben-model";

    /// <summary>How long one answer may take; on a Mac with MLX it is usually under a minute.</summary>
    public TimeSpan ModelTimeout { get; set; } = TimeSpan.FromMinutes(5);

    /// <summary>Answers per learner in 24 hours (failed ones do not count): the model does one at a time.</summary>
    public int DailyLimit { get; set; } = 10;

    /// <summary>Off in tests, which run the worker's steps themselves.</summary>
    public bool RunWorker { get; set; } = true;
}

/// <summary>One task as loaded, with its original JSON, which is what the model was trained on.</summary>
public sealed record WritingTask(TaskDetail Detail, JsonElement Json);

/// <summary>The writing tasks, read once at startup from <see cref="SchreibenOptions.TasksDirectory"/>.</summary>
public sealed class TaskCatalog
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly Dictionary<string, WritingTask> byId;

    public TaskCatalog(IOptions<SchreibenOptions> options)
    {
        ArgumentNullException.ThrowIfNull(options);
        var directory = options.Value.TasksDirectory;
        byId = new Dictionary<string, WritingTask>(StringComparer.Ordinal);
        if (string.IsNullOrWhiteSpace(directory) || !Directory.Exists(directory))
        {
            return;
        }

        foreach (var path in Directory.EnumerateFiles(directory, "*.json").Order(StringComparer.Ordinal))
        {
            using var document = JsonDocument.Parse(File.ReadAllText(path));
            var root = document.RootElement.Clone();
            var detail = root.Deserialize<TaskDetail>(Json)
                ?? throw new InvalidDataException($"{path}: not a writing task");
            byId[detail.Id] = new WritingTask(detail, root);
        }
    }

    public IReadOnlyList<WritingTask> All => [.. byId.Values.OrderBy(t => t.Detail.Id, StringComparer.Ordinal)];

    public WritingTask? Find(string id) => byId.GetValueOrDefault(id);
}
