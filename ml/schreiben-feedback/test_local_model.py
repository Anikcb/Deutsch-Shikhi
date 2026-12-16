"""Tests for local_model.py: merging the LoRA adapter with MLX, and feedback from a local model."""

import json
import os
import unittest
from pathlib import Path

import local_model

try:
    import mlx.core as mx
except ImportError:  # CI runs on Linux, where MLX is not installed.
    mx = None
from build_dataset import SYSTEM_PROMPT, user_message
from check_feedback import example_paths

HERE = Path(__file__).parent
EXAMPLE = json.loads((HERE / "examples" / "a1-message-001.json").read_text(encoding="utf-8"))


class BaseKey(unittest.TestCase):
    PEFT = "base_model.model.model.language_model.layers.3.mlp.down_proj.lora_A.weight"

    def test_new_transformers_names(self):
        base = {"model.language_model.layers.3.mlp.down_proj.weight"}
        self.assertEqual(local_model.base_key(self.PEFT, base), ("model.language_model.layers.3.mlp.down_proj.weight", "A"))

    def test_original_checkpoint_names(self):
        base = {"language_model.model.layers.3.mlp.down_proj.weight"}
        self.assertEqual(local_model.base_key(self.PEFT.replace("lora_A", "lora_B"), base),
                         ("language_model.model.layers.3.mlp.down_proj.weight", "B"))

    def test_unknown_module_is_an_error(self):
        with self.assertRaises(KeyError):
            local_model.base_key(self.PEFT, {"model.language_model.layers.4.mlp.down_proj.weight"})


@unittest.skipIf(mx is None, "MLX is only on Apple silicon")
class Merge(unittest.TestCase):
    def test_merge_adds_the_scaled_low_rank_update(self):
        w = mx.ones((3, 4), dtype=mx.bfloat16)
        a = mx.arange(8, dtype=mx.float32).reshape(2, 4) / 10   # r × in
        b = mx.arange(6, dtype=mx.float32).reshape(3, 2) / 10   # out × r
        merged = local_model.merge({"w": w}, {"w": (a, b)}, scale=2.0)["w"]
        expected = w.astype(mx.float32) + 2.0 * (b @ a)
        self.assertEqual(merged.dtype, mx.bfloat16)  # Stays in the base model's precision.
        self.assertTrue(mx.allclose(merged.astype(mx.float32), expected, atol=0.02).item())

    def test_weights_without_an_adapter_are_unchanged(self):
        other = mx.zeros((2, 2), dtype=mx.bfloat16)
        out = local_model.merge({"w": mx.ones((1, 1)), "other": other}, {}, scale=1.0)
        self.assertIs(out["other"], other)

    def test_adapter_pairs_and_scale_come_from_the_peft_files(self):
        base = {"model.language_model.layers.0.self_attn.q_proj.weight"}
        lora = {
            "base_model.model.model.language_model.layers.0.self_attn.q_proj.lora_A.weight": mx.zeros((2, 4)),
            "base_model.model.model.language_model.layers.0.self_attn.q_proj.lora_B.weight": mx.zeros((4, 2)),
        }
        pairs = local_model.adapter_pairs(lora, base)
        self.assertEqual(list(pairs), ["model.language_model.layers.0.self_attn.q_proj.weight"])
        self.assertEqual(local_model.lora_scale({"r": 16, "lora_alpha": 16}), 1.0)
        self.assertEqual(local_model.lora_scale({"r": 8, "lora_alpha": 16}), 2.0)

    def test_a_half_pair_is_an_error(self):
        base = {"model.language_model.layers.0.self_attn.q_proj.weight"}
        lora = {"base_model.model.model.language_model.layers.0.self_attn.q_proj.lora_A.weight": mx.zeros((2, 4))}
        with self.assertRaises(ValueError):
            local_model.adapter_pairs(lora, base)


class Feedback(unittest.TestCase):
    def test_sends_the_training_prompt_and_returns_checked_feedback(self):
        seen = {}

        def generate(system, user):
            seen.update(system=system, user=user)
            return json.dumps(EXAMPLE["feedback"], ensure_ascii=False)

        result = local_model.feedback(EXAMPLE["task"], EXAMPLE["answer"], generate)
        self.assertEqual(seen, {"system": SYSTEM_PROMPT, "user": user_message(EXAMPLE["task"], EXAMPLE["answer"])})
        self.assertEqual(result["problems"], [])
        self.assertEqual(result["feedback"]["correctedText"], EXAMPLE["feedback"]["correctedText"])

    def test_repairs_a_correction_that_changes_nothing(self):
        fb = json.loads(json.dumps(EXAMPLE["feedback"]))
        quote = EXAMPLE["answer"].split()[0]
        fb["corrections"].insert(0, {"original": quote, "corrected": quote, "type": "spelling", "severity": "error",
                                     "explain": {"en": "x", "bn": "x"}})
        result = local_model.feedback(EXAMPLE["task"], EXAMPLE["answer"], lambda s, u: json.dumps(fb, ensure_ascii=False))
        self.assertIn("no-change", result["fixes"])
        self.assertEqual(len(result["feedback"]["corrections"]), len(EXAMPLE["feedback"]["corrections"]))

    def test_output_that_is_not_json_is_reported_not_raised(self):
        result = local_model.feedback(EXAMPLE["task"], EXAMPLE["answer"], lambda s, u: "Sorry, I cannot help.")
        self.assertIsNone(result["feedback"])
        self.assertEqual(result["problems"], ["the model did not reply with one JSON object"])
        self.assertEqual(result["raw"], "Sorry, I cannot help.")


class Server(unittest.TestCase):
    """The HTTP server the Assessment service calls: POST /feedback {task, answer}."""

    @classmethod
    def setUpClass(cls):
        import threading

        cls.calls = []

        def generate(system, user):
            cls.calls.append(user)
            return json.dumps(EXAMPLE["feedback"], ensure_ascii=False)

        cls.server = local_model.make_server("127.0.0.1", 0, generate)
        cls.url = f"http://127.0.0.1:{cls.server.server_address[1]}"
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def request(self, method, path, body=None):
        import urllib.error
        import urllib.request

        data = None if body is None else (body if isinstance(body, bytes) else json.dumps(body).encode())
        req = urllib.request.Request(self.url + path, data=data, method=method, headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req) as response:
                return response.status, json.loads(response.read())
        except urllib.error.HTTPError as error:
            return error.code, json.loads(error.read())

    def test_health(self):
        self.assertEqual(self.request("GET", "/health"), (200, {"status": "ok"}))

    def test_feedback_returns_the_checked_result(self):
        status, body = self.request("POST", "/feedback", {"task": EXAMPLE["task"], "answer": EXAMPLE["answer"]})
        self.assertEqual(status, 200)
        self.assertEqual(body["problems"], [])
        self.assertEqual(body["feedback"]["correctedText"], EXAMPLE["feedback"]["correctedText"])
        self.assertNotIn("raw", body)  # The raw reply stays in the server log, not in the app.
        self.assertEqual(self.calls[-1], user_message(EXAMPLE["task"], EXAMPLE["answer"]))

    def test_a_bad_request_is_400(self):
        self.assertEqual(self.request("POST", "/feedback", {"answer": "x"})[0], 400)
        self.assertEqual(self.request("POST", "/feedback", {"task": EXAMPLE["task"], "answer": "  "})[0], 400)
        self.assertEqual(self.request("POST", "/feedback", b"not json")[0], 400)

    def test_a_chunked_body_is_read_too(self):
        """.NET's PostAsJsonAsync streams the body without a Content-Length."""
        import http.client

        body = json.dumps({"task": EXAMPLE["task"], "answer": EXAMPLE["answer"]}).encode()
        conn = http.client.HTTPConnection("127.0.0.1", self.server.server_address[1])
        conn.putrequest("POST", "/feedback")
        conn.putheader("Content-Type", "application/json")
        conn.putheader("Transfer-Encoding", "chunked")
        conn.endheaders()
        for i in range(0, len(body), 100):
            part = body[i : i + 100]
            conn.send(f"{len(part):x}\r\n".encode() + part + b"\r\n")
        conn.send(b"0\r\n\r\n")
        response = conn.getresponse()
        self.assertEqual(response.status, 200, response.read())
        conn.close()

    def test_unknown_path_is_404(self):
        self.assertEqual(self.request("GET", "/nothing")[0], 404)


@unittest.skipUnless(os.environ.get("RUN_MLX") and local_model.MLX_DIR.exists(),
                     "set RUN_MLX=1 after `python local_model.py prepare` to run the real model")
class RealModel(unittest.TestCase):
    """Integration: the converted run-2 model answers a validation example on this Mac."""

    def test_the_local_model_gives_feedback_that_parses(self):
        from build_dataset import assign_splits

        examples = [json.loads(p.read_text(encoding="utf-8")) for p in example_paths()]
        example = assign_splits(examples)["valid"][0]
        result = local_model.feedback(example["task"], example["answer"], local_model.load_generate())
        self.assertIsNotNone(result["feedback"], result["raw"][:500])
        self.assertEqual(len(result["feedback"]["points"]), len(example["task"]["points"]))


if __name__ == "__main__":
    unittest.main()
