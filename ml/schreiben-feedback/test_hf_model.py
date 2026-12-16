"""Tests for the Hugging Face model helpers used in the Colab notebook. Run: python3 -m unittest -v

The real model needs a GPU, so these tests use a fake tokenizer and model that behave like the
transformers ones in the ways that matter: chat templates, left padding, and generate() returning
the prompt followed by the new tokens. Each character is one token, so the tests can read them.
"""

import json
import tempfile
import unittest
from pathlib import Path

from hf_model import make_generate_many, training_texts

PAD, EOS, END_OF_TURN = 0, 1, 2


class Encoding(dict):
    def to(self, device):
        self.device = device
        return self


class Rows(list):
    """Enough of a 2-D tensor: rows, .shape and .tolist() on a slice."""

    @property
    def shape(self):
        return (len(self), len(self[0]))


class Row(list):
    def __getitem__(self, index):
        value = super().__getitem__(index)
        return Row(value) if isinstance(index, slice) else value

    def tolist(self):
        return list(self)


class FakeTokenizer:
    def __init__(self):
        self.pad_token, self.eos_token, self.eos_token_id = None, "<eos>", EOS
        self.padding_side = "right"
        self.calls = []

    def apply_chat_template(self, messages, tokenize, add_generation_prompt=False):
        assert tokenize is False
        text = "".join(f"[{m['role']}]{m['content']}" for m in messages)
        return text + ("[model]" if add_generation_prompt else "")

    def __call__(self, texts, return_tensors, padding, add_special_tokens):
        self.calls.append({"padding_side": self.padding_side, "pad_token": self.pad_token,
                           "padding": padding, "add_special_tokens": add_special_tokens})
        width = max(len(t) for t in texts)
        ids = Rows(Row([PAD] * (width - len(t)) + [ord(c) for c in t]) for t in texts)
        return Encoding(input_ids=ids, attention_mask=None)

    def decode(self, ids, skip_special_tokens):
        assert skip_special_tokens
        return "".join(chr(i) for i in ids if i > END_OF_TURN)


class FakeProcessor:
    """Gemma 3 loads as a processor that wraps the real tokenizer."""

    def __init__(self):
        self.tokenizer = FakeTokenizer()

    def apply_chat_template(self, *args, **kwargs):
        return self.tokenizer.apply_chat_template(*args, **kwargs)


class GenerationConfig:
    eos_token_id = [EOS, END_OF_TURN]


class FakeModel:
    device = "cuda:0"
    generation_config = GenerationConfig()

    def __init__(self, replies):
        self.replies = replies  # The new tokens for each row, as text; "$" stands for end_of_turn.
        self.kwargs = None

    def generate(self, input_ids, attention_mask, **kwargs):
        self.kwargs = kwargs
        limit = kwargs["max_new_tokens"]
        new = [[END_OF_TURN if c == "$" else ord(c) for c in reply][:limit] for reply in self.replies]
        width = max(len(n) for n in new)
        return Rows(Row(list(row) + n + [PAD] * (width - len(n))) for row, n in zip(input_ids, new))


class GenerateMany(unittest.TestCase):
    def test_only_the_new_tokens_are_returned(self):
        generate = make_generate_many(FakeModel(['{"a": 1}$', "{}$"]), FakeTokenizer(), max_new_tokens=50)
        self.assertEqual(generate("SYS", ["first", "second answer"]), [('{"a": 1}', None), ("{}", None)])

    def test_a_reply_cut_off_by_the_limit_is_marked(self):
        generate = make_generate_many(FakeModel(['{"a": 1, "b": 2}$', "{}$"]), FakeTokenizer(), max_new_tokens=5)
        replies = generate("SYS", ["one", "two"])
        self.assertEqual(replies[0], ('{"a":', "max_tokens"))
        self.assertEqual(replies[1], ("{}", None))

    def test_the_prompt_is_the_chat_template_with_the_system_and_user_message(self):
        model, tokenizer = FakeModel(["x$"]), FakeTokenizer()
        make_generate_many(model, tokenizer, max_new_tokens=10)("SYS", ["hello"])
        self.assertEqual(tokenizer.calls[0]["padding"], True)
        self.assertEqual(tokenizer.calls[0]["add_special_tokens"], False)  # The template adds them.

    def test_batches_are_padded_on_the_left_with_a_pad_token(self):
        tokenizer = FakeTokenizer()
        make_generate_many(FakeModel(["x$", "y$"]), tokenizer, max_new_tokens=10)("S", ["a", "longer"])
        self.assertEqual(tokenizer.calls[0]["padding_side"], "left")
        self.assertEqual(tokenizer.calls[0]["pad_token"], "<eos>")

    def test_decoding_is_greedy_and_cached(self):
        """Greedy, so runs repeat; cached, or every new token re-reads the whole prompt (hours per answer)."""
        model = FakeModel(["x$"])
        make_generate_many(model, FakeTokenizer(), max_new_tokens=7)("S", ["a"])
        self.assertEqual(model.kwargs, {"max_new_tokens": 7, "do_sample": False, "use_cache": True})

    def test_a_processor_wrapping_a_tokenizer_works(self):
        processor = FakeProcessor()
        replies = make_generate_many(FakeModel(["ok$"]), processor, max_new_tokens=10)("S", ["a"])
        self.assertEqual(replies, [("ok", None)])
        self.assertEqual(processor.tokenizer.calls[0]["padding_side"], "left")


class TrainingTexts(unittest.TestCase):
    def test_one_text_per_chat_with_the_reply_and_no_generation_prompt(self):
        chats = [
            {"messages": [{"role": "system", "content": "S"}, {"role": "user", "content": "U1"},
                          {"role": "assistant", "content": "A1"}]},
            {"messages": [{"role": "system", "content": "S"}, {"role": "user", "content": "U2"},
                          {"role": "assistant", "content": "A2"}]},
        ]
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "train.jsonl"
            path.write_text("".join(json.dumps(c) + "\n" for c in chats), encoding="utf-8")
            texts = training_texts(path, FakeTokenizer())
        self.assertEqual(texts, ["[system]S[user]U1[assistant]A1", "[system]S[user]U2[assistant]A2"])

    def test_the_real_training_file_gives_one_text_per_example(self):
        path = Path(__file__).parent / "build" / "train.jsonl"
        if not path.exists():
            self.skipTest("run build_dataset.py first")
        lines = path.read_text(encoding="utf-8").splitlines()
        self.assertEqual(len(training_texts(path, FakeTokenizer())), len(lines))


if __name__ == "__main__":
    unittest.main()
