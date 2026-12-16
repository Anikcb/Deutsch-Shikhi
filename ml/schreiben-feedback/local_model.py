"""Runs the trained feedback model on this Mac with MLX (Apple's framework for the Apple-silicon GPU).

    python local_model.py prepare      # once: base model + run-2 adapter -> build/mlx-run-2 (4-bit MLX)
    python local_model.py feedback --task tasks/a1-message-004.json --answer "Hallo Mia, ..."
    python local_model.py serve --port 8765   # HTTP for the Assessment service: POST /feedback, GET /health

prepare downloads the base model (unsloth/gemma-3-4b-it, about 8.6 GB, no access request needed),
merges the LoRA adapter into it and converts the result to 4-bit MLX (about 2.5 GB). The merge is
done with MLX itself, so no PyTorch is needed:  W' = W + (lora_alpha / r) · B · A  for each adapted
weight, kept in the base model's bfloat16.

Install with  pip install -r requirements-mlx.txt  (Apple silicon only; CI skips the MLX tests).

feedback() is what an app calls: it sends the same system and user messages as in training, parses
the JSON, runs repair.py and then check_feedback.py, and never raises on a bad reply. Show the result
as AI feedback that may be wrong: run 2 states a false grammar rule in about 3 of 10 corrections
before repair (repair drops those it can recognise).
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
from pathlib import Path
from typing import Callable

from build_dataset import SYSTEM_PROMPT, user_message
from check_feedback import check, load_grammar_slugs
from evaluate import parse_output
from repair import repair

HERE = Path(__file__).parent
BASE_MODEL = "unsloth/gemma-3-4b-it"  # The full-precision weights the run-2 adapter was trained on (in 4-bit).
ADAPTER_DIR = HERE / "build" / "kaggle-run-2" / "schreiben-lora"
MERGED_DIR = HERE / "build" / "merged-run-2"
MLX_DIR = HERE / "build" / "mlx-run-2"
MAX_NEW_TOKENS = 2048
NOT_JSON = "the model did not reply with one JSON object"


# ---------------------------------------------------------------- merging the adapter

def base_key(peft_key: str, base_keys: set[str]) -> tuple[str, str]:
    """The base weight a PEFT LoRA tensor belongs to, and whether it is A or B.

    PEFT names it base_model.model.<module>.lora_A.weight; the base checkpoint may name the same
    module model.language_model.layers… (new transformers) or language_model.model.layers… (original)."""
    module, _, rest = peft_key.removeprefix("base_model.model.").rpartition(".lora_")
    half = rest.removesuffix(".weight")
    candidates = [f"{module}.weight"]
    if module.startswith("model.language_model."):
        candidates.append("language_model.model." + module.removeprefix("model.language_model.") + ".weight")
    for key in candidates:
        if key in base_keys:
            return key, half
    raise KeyError(f"no base weight for {peft_key} (tried {candidates})")


def adapter_pairs(lora: dict, base_keys: set[str]) -> dict[str, tuple]:
    """base weight key -> (A, B) for every adapted weight."""
    halves: dict[str, dict[str, object]] = {}
    for key, value in lora.items():
        target, half = base_key(key, base_keys)
        halves.setdefault(target, {})[half] = value
    pairs = {}
    for target, h in halves.items():
        if set(h) != {"A", "B"}:
            raise ValueError(f"{target}: adapter has only lora_{''.join(h)}")
        pairs[target] = (h["A"], h["B"])
    return pairs


def lora_scale(config: dict) -> float:
    return config["lora_alpha"] / config["r"]


def merge(weights: dict, pairs: dict, scale: float) -> dict:
    """W + scale · B·A for each weight with an adapter, computed in float32 and stored in W's dtype."""
    import mlx.core as mx  # Imported here: MLX exists only on Apple silicon, and CI runs on Linux.

    out = dict(weights)
    for key, (a, b) in pairs.items():
        if key in weights:
            w = weights[key]
            out[key] = (w.astype(mx.float32) + scale * (b.astype(mx.float32) @ a.astype(mx.float32))).astype(w.dtype)
    return out


def prepare(adapter_dir: Path = ADAPTER_DIR, mlx_dir: Path = MLX_DIR) -> Path:
    """Base model + adapter -> 4-bit MLX model in mlx_dir."""
    import mlx.core as mx
    from huggingface_hub import snapshot_download
    from mlx_lm import convert

    base = Path(snapshot_download(BASE_MODEL, allow_patterns=["*.json", "*.safetensors", "tokenizer.model", "*.jinja"]))
    shards = sorted(base.glob("*.safetensors"))
    base_keys = set(json.loads((base / "model.safetensors.index.json").read_text())["weight_map"])
    config = json.loads((adapter_dir / "adapter_config.json").read_text())
    pairs = adapter_pairs(mx.load(str(adapter_dir / "adapter_model.safetensors")), base_keys)
    scale = lora_scale(config)

    if MERGED_DIR.exists():
        shutil.rmtree(MERGED_DIR)
    MERGED_DIR.mkdir(parents=True)
    done = 0
    for shard in shards:
        weights = mx.load(str(shard))
        merged = merge(weights, pairs, scale)
        done += sum(1 for k in pairs if k in weights)
        mx.save_safetensors(str(MERGED_DIR / shard.name), merged, metadata={"format": "pt"})
        del weights, merged
    if done != len(pairs):
        raise ValueError(f"merged {done} of {len(pairs)} adapted weights")
    for f in base.iterdir():
        if f.suffix != ".safetensors":
            shutil.copy(f, MERGED_DIR / f.name)
    print(f"merged {done} weights (scale {scale}) into {MERGED_DIR}")

    if mlx_dir.exists():
        shutil.rmtree(mlx_dir)
    mx.set_default_device(mx.cpu)  # On the GPU, quantising hit a Metal timeout on a 16 GB M2; the CPU takes ~15 s.
    convert(str(MERGED_DIR), mlx_path=str(mlx_dir), quantize=True, q_bits=4, q_group_size=64)
    mx.set_default_device(mx.gpu)
    shutil.rmtree(MERGED_DIR)  # 8.6 GB; the base model stays in the Hugging Face cache.
    print(f"4-bit MLX model in {mlx_dir}")
    return mlx_dir


# ---------------------------------------------------------------- feedback

Generate = Callable[[str, str], str]


def load_generate(mlx_dir: Path = MLX_DIR, max_new_tokens: int = MAX_NEW_TOKENS) -> Generate:
    """generate(system, user) -> reply text, with the local MLX model (greedy, as in evaluation)."""
    from mlx_lm import generate, load

    model, tokenizer = load(str(mlx_dir))

    def run(system: str, user: str) -> str:
        messages = [{"role": "system", "content": system}, {"role": "user", "content": user}]
        prompt = tokenizer.apply_chat_template(messages, add_generation_prompt=True, tokenize=False)
        ids = tokenizer.encode(prompt, add_special_tokens=False)  # The template already starts with <bos>.
        return generate(model, tokenizer, ids, max_tokens=max_new_tokens)

    return run


def feedback(task: dict, answer: str, generate: Generate) -> dict:
    """{feedback, fixes, problems, raw}: the repaired feedback (None if the reply is not JSON), the repair
    codes applied, what check_feedback.py still rejects (as text), and the model's raw reply."""
    raw = generate(SYSTEM_PROMPT, user_message(task, answer))
    parsed = parse_output(raw)
    if parsed is None:
        return {"feedback": None, "fixes": [], "problems": [NOT_JSON], "raw": raw}
    slugs = load_grammar_slugs()
    fixed, fixes = repair(task, answer, parsed, slugs)
    try:
        problems = [str(p) for p in check(task, answer, fixed, slugs)]
    except Exception as error:  # A reply missing whole parts can trip the checker; report, never raise.
        problems = [f"check failed: {error}"]
    return {"feedback": fixed, "fixes": fixes, "problems": problems, "raw": raw}


# ---------------------------------------------------------------- HTTP server

MAX_ANSWER_CHARS = 4000


def make_server(host: str, port: int, generate: Generate):
    """A small HTTP server: POST /feedback {"task": {...}, "answer": "..."} -> {feedback, fixes, problems};
    GET /health -> {"status": "ok"}. One request runs the model at a time (MLX holds one model in
    GPU memory); the rest wait their turn. The raw reply is logged, not returned."""
    import threading
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

    lock = threading.Lock()

    class Handler(BaseHTTPRequestHandler):
        def _send(self, status: int, body: dict) -> None:
            data = json.dumps(body, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def _body(self) -> bytes:
            """The request body, sent with a Content-Length or chunked (as .NET streams JSON)."""
            if "chunked" in self.headers.get("Transfer-Encoding", "").lower():
                parts = []
                while True:
                    size = int(self.rfile.readline().split(b";")[0].strip() or b"0", 16)
                    if size == 0:
                        self.rfile.readline()  # The blank line after the last chunk.
                        return b"".join(parts)
                    if sum(map(len, parts)) + size > 64 * MAX_ANSWER_CHARS:
                        raise ValueError("request too large")
                    parts.append(self.rfile.read(size))
                    self.rfile.readline()  # The CRLF after each chunk.
            return self.rfile.read(int(self.headers.get("Content-Length", 0)))

        def do_GET(self):
            if self.path == "/health":
                self._send(200, {"status": "ok"})
            else:
                self._send(404, {"error": "not found"})

        def do_POST(self):
            if self.path != "/feedback":
                self._send(404, {"error": "not found"})
                return
            try:
                body = json.loads(self._body() or b"null")
                task, answer = body["task"], body["answer"]
                if not isinstance(task, dict) or not isinstance(answer, str) or not answer.strip():
                    raise ValueError("task must be an object and answer a non-empty string")
                if len(answer) > MAX_ANSWER_CHARS:
                    raise ValueError(f"answer is longer than {MAX_ANSWER_CHARS} characters")
            except (ValueError, KeyError, TypeError) as error:
                self._send(400, {"error": f"bad request: {error}"})
                return
            with lock:
                result = feedback(task, answer, generate)
            self.log_message("task %s: %d fixes, %d problems; raw reply: %s", task.get("id"),
                             len(result["fixes"]), len(result["problems"]), result["raw"][:2000].replace("\n", " "))
            self._send(200, {k: v for k, v in result.items() if k != "raw"})

        def log_message(self, format, *args):  # noqa: A002 (BaseHTTPRequestHandler's name)
            sys.stderr.write(f"[schreiben-model] {format % args}\n")

    return ThreadingHTTPServer((host, port), Handler)


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("prepare")
    serve = sub.add_parser("serve")
    serve.add_argument("--host", default="127.0.0.1")
    serve.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8765")))
    fb = sub.add_parser("feedback")
    fb.add_argument("--task", type=Path, required=True)
    fb.add_argument("--answer", required=True)
    args = parser.parse_args(argv)
    if args.command == "prepare":
        prepare()
        return 0
    if args.command == "serve":
        generate = load_generate()
        server = make_server(args.host, args.port, generate)
        print(f"schreiben-model listening on http://{args.host}:{args.port}", flush=True)
        server.serve_forever()
        return 0
    task = json.loads(args.task.read_text(encoding="utf-8"))
    result = feedback(task, args.answer, load_generate())
    print(json.dumps({k: v for k, v in result.items() if k != "raw"}, ensure_ascii=False, indent=2))
    return 0 if result["feedback"] is not None else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
