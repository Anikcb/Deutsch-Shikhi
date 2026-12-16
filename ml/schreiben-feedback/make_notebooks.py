"""Generates the training notebooks, so the Colab and Kaggle versions never drift apart.

    python make_notebooks.py        # → train_colab.ipynb, train_kaggle.ipynb

Edit this file, not the notebooks: test_notebook.py checks that each notebook is exactly what this
generates. Only getting the bundle in, the GPU hint, and getting the results out differ by platform.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

HERE = Path(__file__).parent
NOTEBOOKS = {"colab": "train_colab.ipynb", "kaggle": "train_kaggle.ipynb"}

INTRO = {
    "colab": """
1. Upload `schreiben-colab.zip` (made on the laptop with `python make_bundle.py`).
2. Load **Gemma 3 4B** in 4-bit, check it generates at a normal speed, and score it **untrained** on a sample of 10 validation examples (with the guided prompt: rubric, schema and one example).
3. Fine-tune it with **QLoRA** on the 200 training examples.
4. Score the **trained** model on all 43 validation examples, and on the same 10 for a fair before/after (with the short training prompt, as the app will use it).
5. Download the adapter, the outputs and the reports.

**Runtime → Change runtime type → T4 GPU**, then *Run all*. Expect about an hour; free Colab sessions can stop after a while, and the prediction runs resume where they stopped if you re-run a cell.
""",
    "kaggle": """
**Once:** on kaggle.com, verify your phone number (needed for GPU and internet), then *Create → New Dataset*, upload `schreiben-colab.zip` (made on the laptop with `python make_bundle.py`) and create it. Kaggle unzips it; that's fine.

**Each run:**
1. *Create → New Notebook*, then *File → Import Notebook* and choose `train_kaggle.ipynb`.
2. In the right panel: *Session options → Accelerator → GPU T4 x2*, and *Internet → On*.
3. *Add Input → Your Work → Datasets* and add the dataset with the bundle.
4. *Save Version → Save & Run All (Commit)*. It runs in the background (up to 12 hours), so you can close the browser.
5. When it finishes, open the version's *Output* tab and download `schreiben-results.zip`: the adapter, the outputs and the reports.

The notebook loads **Gemma 3 4B** in 4-bit, checks its speed, scores it **untrained** on 10 validation examples (guided prompt), fine-tunes it with **QLoRA** on the 200 training examples, and scores it **trained** on all 43 and on the same 10 (training prompt). About an hour.
""",
}

SETUP = {
    "colab": """
import os, sys, zipfile
from google.colab import files

if not os.path.exists("schreiben-colab.zip"):
    files.upload()  # choose build/schreiben-colab.zip
with zipfile.ZipFile("schreiben-colab.zip") as z:
    z.extractall("/content/deutsch-shikhi")
os.chdir("/content/deutsch-shikhi/ml/schreiben-feedback")
sys.path.insert(0, os.getcwd())
!python -m unittest -q test_evaluate test_predict test_hf_model
""",
    "kaggle": """
import glob, os, shutil, sys, zipfile

os.environ["CUDA_VISIBLE_DEVICES"] = "0"  # Kaggle gives two T4s; this pipeline uses one. Must come before torch.
WORK = "/kaggle/working/deutsch-shikhi"

zips = glob.glob("/kaggle/input/**/schreiben-colab.zip", recursive=True)
unzipped = glob.glob("/kaggle/input/**/ml/schreiben-feedback/evaluate.py", recursive=True)  # Kaggle unzips uploads.
if zips:
    with zipfile.ZipFile(zips[0]) as z:
        z.extractall(WORK)
elif unzipped:
    shutil.copytree(unzipped[0].removesuffix("ml/schreiben-feedback/evaluate.py"), WORK, dirs_exist_ok=True)
else:
    raise FileNotFoundError("Add the dataset with schreiben-colab.zip: Add Input → Your Work → Datasets")
!chmod -R u+w {WORK}
os.chdir(f"{WORK}/ml/schreiben-feedback")
sys.path.insert(0, os.getcwd())
!python -m unittest -q test_evaluate test_predict test_hf_model
""",
}

GPU_HINT = {
    "colab": "No GPU: Runtime → Change runtime type → T4 GPU",
    "kaggle": "No GPU: Session options → Accelerator → GPU T4 x2",
}

RESUME = {
    "colab": "if Colab restarts, run all cells again and it continues where it stopped.",
    "kaggle": "if you run the cells by hand and the session restarts, run them again and it continues where it stopped.",
}

SAVE = {
    "colab": """
model.save_pretrained("schreiben-lora")
tokenizer.save_pretrained("schreiben-lora")
!zip -qr schreiben-results.zip schreiben-lora build/preds-*.jsonl build/report-*.json
files.download("schreiben-results.zip")
""",
    "kaggle": """
model.save_pretrained("schreiben-lora")
tokenizer.save_pretrained("schreiben-lora")
!zip -qr /kaggle/working/schreiben-results.zip schreiben-lora build/preds-*.jsonl build/report-*.json
print("Done: download schreiben-results.zip from this version's Output tab.")
""",
}

METADATA = {
    "colab": {
        "accelerator": "GPU",
        "colab": {"provenance": [], "gpuType": "T4"},
        "kernelspec": {"name": "python3", "display_name": "Python 3"},
        "language_info": {"name": "python"},
    },
    "kaggle": {
        "kaggle": {"accelerator": "nvidiaTeslaT4", "isInternetEnabled": True, "isGpuEnabled": True,
                   "language": "python", "sourceType": "notebook"},
        "kernelspec": {"name": "python3", "display_name": "Python 3"},
        "language_info": {"name": "python"},
    },
}


def build_notebook(platform: str) -> dict:
    cells: list[dict] = []

    def md(text: str) -> None:
        cells.append({"cell_type": "markdown", "metadata": {}, "source": text.strip("\n").splitlines(keepends=True)})

    def code(text: str) -> None:
        cells.append({"cell_type": "code", "metadata": {}, "execution_count": None, "outputs": [],
                      "source": text.strip("\n").splitlines(keepends=True)})

    md("""
# Schreiben feedback: baseline and fine-tuning (Phase 4)

Fine-tunes a small model to give feedback on A1/A2 Schreiben answers, and measures it before and after.
""" + INTRO[platform])

    code("""
!nvidia-smi --query-gpu=name,memory.total --format=csv
""")

    md("## 1. Install and unpack")
    code("""
%pip install -q unsloth jsonschema
""")
    code(SETUP[platform])

    md("""
## 2. Settings

Gemma 3 is chosen for its tokenizer: it needs far fewer tokens for Bengali than most small models, and every reply is part Bengali.
`MAX_SEQ` must fit the guided prompt plus a reply (the baseline cell checks this); training examples are under 3k tokens.
""")
    code("""
MODEL = "unsloth/gemma-3-4b-it"
MAX_SEQ = 10240
MAX_NEW_TOKENS = 2048         # The longest reference reply is about 1.5k tokens.
MAX_NEW_TOKENS_BEFORE = 1536  # The untrained model often rambles; a reply this long has failed anyway.
BATCH_BEFORE = 1              # Guided prompts are long: 4 at once ran Colab out of memory.
BASELINE_EXAMPLES = 10        # The untrained model is slow on long prompts: measure a sample, not all 43.
BATCH_AFTER = 8
EPOCHS = 2
LORA_RANK = 16
""")

    md("## 3. Load the model")
    code("""
from unsloth import FastModel
from unsloth.chat_templates import get_chat_template

model, tokenizer = FastModel.from_pretrained(MODEL, max_seq_length=MAX_SEQ, load_in_4bit=True)
tokenizer = get_chat_template(tokenizer, chat_template="gemma-3")
""")

    md("""### Speed check

Times exactly 64 new tokens with the cache on. A T4 managed 27 tokens/s on Kaggle; without the cache it was 4.7,
which is what made the first runs take hours. If this cell stops with *Too slow*, don't run on: send the printed line.
""")
    code(f"""
import time, torch

SPEED_TOKENS = 64
MIN_TOKENS_PER_SECOND = 10

assert torch.cuda.is_available(), "{GPU_HINT[platform]}"
FastModel.for_inference(model)
inner = getattr(tokenizer, "tokenizer", tokenizer)
ids = inner("Zähle von 1 bis 60:", return_tensors="pt").to(model.device)
model.generate(**ids, max_new_tokens=8, do_sample=False, use_cache=True)  # Warm-up: the first call is slower.
torch.cuda.synchronize()
start = time.time()
model.generate(**ids, max_new_tokens=SPEED_TOKENS, min_new_tokens=SPEED_TOKENS, do_sample=False, use_cache=True)
torch.cuda.synchronize()
speed = SPEED_TOKENS / (time.time() - start)
print(f"{{speed:.1f}} tokens/s on {{model.device}} ({{torch.cuda.get_device_name(0)}})")
assert speed > MIN_TOKENS_PER_SECOND, "Too slow: generation is not using the GPU or its cache"
""")

    md(f"""## 4. Baseline: the untrained model

A sample of 10, one at a time: about 1 to 2 minutes each. Each answer is saved as soon as it is written: {RESUME[platform]}""")
    code("""
from pathlib import Path
from evaluate import references
from predict import guided_system_prompt, run_many
from hf_model import make_generate_many

import gc, time, torch

valid = references("valid")
sample = {key: valid[key] for key in sorted(valid)[::4][:BASELINE_EXAMPLES]}  # Spread over the tasks.
system = guided_system_prompt()
probe = tokenizer.apply_chat_template([{"role": "system", "content": system}, {"role": "user", "content": "x"}],
                                      tokenize=False, add_generation_prompt=True)
prompt_tokens = len(tokenizer(text=probe)["input_ids"])
print("guided prompt:", prompt_tokens, "tokens")
assert prompt_tokens + 1000 + MAX_NEW_TOKENS_BEFORE <= MAX_SEQ, "raise MAX_SEQ in the settings cell"

started = time.time()

def show(done, total):
    gc.collect()
    torch.cuda.empty_cache()
    minutes = (time.time() - started) / 60
    print(f"{done}/{total} answered, {minutes:.1f} min so far", flush=True)

FastModel.for_inference(model)
counts = run_many(sample, make_generate_many(model, tokenizer, MAX_NEW_TOKENS_BEFORE), system,
                  Path("build/preds-base-guided.jsonl"), batch_size=BATCH_BEFORE, progress=show)
print(counts)
""")
    code("""
!python evaluate.py --split valid --predictions build/preds-base-guided.jsonl --ids-from build/preds-base-guided.jsonl --report build/report-base-guided.json
""")

    md("## 5. Fine-tune with QLoRA")
    code("""
from datasets import Dataset
from hf_model import training_texts

model = FastModel.get_peft_model(
    model,
    finetune_vision_layers=False, finetune_language_layers=True,
    finetune_attention_modules=True, finetune_mlp_modules=True,
    r=LORA_RANK, lora_alpha=LORA_RANK, lora_dropout=0, bias="none", random_state=3407,
)
# The chat template already starts with <bos>; the trainer adds it again, so drop it here.
texts = [t.removeprefix("<bos>") for t in training_texts("build/train.jsonl", tokenizer)]
dataset = Dataset.from_dict({"text": texts})
lengths = [len(tokenizer(text=t)["input_ids"]) for t in texts]
print(len(texts), "examples; longest", max(lengths), "tokens")
""")
    code("""
from trl import SFTConfig, SFTTrainer
from unsloth.chat_templates import train_on_responses_only

trainer = SFTTrainer(
    model=model,
    tokenizer=tokenizer,
    train_dataset=dataset,
    args=SFTConfig(
        dataset_text_field="text",
        max_seq_length=4096,
        per_device_train_batch_size=2,
        gradient_accumulation_steps=4,
        num_train_epochs=EPOCHS,
        learning_rate=2e-4,
        warmup_steps=5,
        lr_scheduler_type="linear",
        optim="adamw_8bit",
        weight_decay=0.01,
        logging_steps=5,
        seed=3407,
        output_dir="outputs",
        report_to="none",
    ),
)
# Learn only the feedback (the model's turn), not the prompt.
trainer = train_on_responses_only(trainer, instruction_part="<start_of_turn>user\\n", response_part="<start_of_turn>model\\n")
FastModel.for_training(model)
stats = trainer.train()
print(stats)
""")

    md("## 6. The trained model, with the training prompt")
    code("""
from build_dataset import SYSTEM_PROMPT

FastModel.for_inference(model)
started = time.time()  # For the progress lines.
counts = run_many(valid, make_generate_many(model, tokenizer, MAX_NEW_TOKENS), SYSTEM_PROMPT,
                  Path("build/preds-finetuned.jsonl"), batch_size=BATCH_AFTER, progress=show)
print(counts)
""")
    code("""
!python evaluate.py --split valid --predictions build/preds-finetuned.jsonl --report build/report-finetuned.json
!python evaluate.py --split valid --predictions build/preds-finetuned.jsonl --ids-from build/preds-base-guided.jsonl --report build/report-finetuned-sample.json
!python evaluate.py --split valid --predictions build/preds-finetuned.jsonl --repair --report build/report-finetuned-repaired.json
""")

    md("## 7. Before and after")
    code("""
import json

def row(name, before, after):
    show = lambda v: "n/a" if v is None else f"{100 * v:5.1f}%"
    print(f"{name:<24} {show(before):>8} {show(after):>8}")

b, a = (json.load(open(f"build/report-{n}.json")) for n in ("base-guided", "finetuned-sample"))
print(f"Same {b['n']} examples, before and after training (all 43 after: see the report above)")
print(f"{'':<24} {'before':>8} {'after':>8}")
row("valid output", b["valid"], a["valid"])
row("correction recall", b["corrections"]["recall"], a["corrections"]["recall"])
row("correction precision", b["corrections"]["precision"], a["corrections"]["precision"])
row("meaning errors caught", b["meaning_recall"], a["meaning_recall"])
row("accuracy score exact", b["scores"]["accuracy"]["exact"], a["scores"]["accuracy"]["exact"])
row("points", b["points"], a["points"])
""")

    md("## 8. Save the results")
    code(SAVE[platform])

    return {"nbformat": 4, "nbformat_minor": 5, "metadata": METADATA[platform], "cells": cells}


def write_notebooks() -> list[Path]:
    paths = []
    for platform, name in NOTEBOOKS.items():
        path = HERE / name
        path.write_text(json.dumps(build_notebook(platform), ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        paths.append(path)
    return paths


if __name__ == "__main__":
    for path in write_notebooks():
        print("wrote", path.name)
    sys.exit(0)
