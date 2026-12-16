"""Helpers that connect a Hugging Face model to the rest of the pipeline (used in the Colab notebook).

    training_texts(path, tokenizer)                 -> chat texts for supervised fine-tuning
    make_generate_many(model, tokenizer, max_new)   -> generate_many for predict.run_many

Nothing here imports torch or transformers, so it is tested on a laptop with a fake model
(test_hf_model.py); the notebook passes in the real ones.
"""

from __future__ import annotations

import json
from pathlib import Path


def _inner(tokenizer):
    """Gemma 3 loads as a processor; the text tokenizer sits inside it."""
    return getattr(tokenizer, "tokenizer", tokenizer)


def training_texts(path: Path, tokenizer) -> list[str]:
    """One chat-template text per line of a build/*.jsonl file, the reply included."""
    texts = []
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        if line.strip():
            messages = json.loads(line)["messages"]
            texts.append(tokenizer.apply_chat_template(messages, tokenize=False))
    return texts


def _stop_ids(model, tok) -> set[int]:
    configured = getattr(getattr(model, "generation_config", None), "eos_token_id", None)
    ids = set(configured if isinstance(configured, (list, tuple)) else [configured])
    ids.add(tok.eos_token_id)
    return {i for i in ids if i is not None}


def make_generate_many(model, tokenizer, max_new_tokens: int):
    """generate_many(system, users) -> [(reply, error or None)], greedy, in batches.

    A reply that never reached a stop token was cut off by max_new_tokens: error "max_tokens".
    """
    tok = _inner(tokenizer)
    stop = _stop_ids(model, tok)

    def generate_many(system: str, users: list[str]) -> list[tuple[str, str | None]]:
        prompts = [
            tokenizer.apply_chat_template(
                [{"role": "system", "content": system}, {"role": "user", "content": user}],
                tokenize=False,
                add_generation_prompt=True,
            )
            for user in users
        ]
        tok.padding_side = "left"  # New tokens must follow the prompt directly in every row.
        if tok.pad_token is None:
            tok.pad_token = tok.eos_token
        inputs = tok(prompts, return_tensors="pt", padding=True, add_special_tokens=False).to(model.device)
        # use_cache: without it every new token re-reads the whole prompt, hours per answer.
        outputs = model.generate(**inputs, max_new_tokens=max_new_tokens, do_sample=False, use_cache=True)
        width = inputs["input_ids"].shape[1]
        replies = []
        for row in outputs:
            new = row[width:]
            new = new.tolist() if hasattr(new, "tolist") else list(new)
            finished = any(t in stop for t in new)
            replies.append((tok.decode(new, skip_special_tokens=True).strip(), None if finished else "max_tokens"))
        return replies

    return generate_many
