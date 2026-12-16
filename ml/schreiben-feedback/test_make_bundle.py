"""Tests for the Colab bundle. Run: python3 -m unittest -v

The notebook unzips one file and runs the same code that is tested here, so the bundle must hold
everything that code reads (data, tasks, schema, rubric, grammar lessons) at the same relative
paths, and nothing that belongs to this laptop (.venv, caches, old predictions).
"""

import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

from evaluate import references
from make_bundle import PREFIX, make_bundle

HERE = Path(__file__).parent


class Bundle(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.zip_path = Path(cls.tmp.name) / "bundle.zip"
        make_bundle(cls.zip_path)
        with zipfile.ZipFile(cls.zip_path) as z:
            cls.names = set(z.namelist())

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_it_holds_the_code_and_the_rules(self):
        for name in ("check_feedback.py", "build_dataset.py", "evaluate.py", "predict.py", "hf_model.py",
                     "schreiben.schema.json", "RUBRIC.md", "requirements.txt"):
            self.assertIn(f"{PREFIX}/{name}", self.names)

    def test_it_holds_the_training_files(self):
        for split in ("train", "valid", "test"):
            self.assertIn(f"{PREFIX}/build/{split}.jsonl", self.names)

    def test_it_holds_every_task_example_and_grammar_lesson(self):
        def count(prefix):
            return sum(1 for n in self.names if n.startswith(prefix) and n.endswith(".json"))

        self.assertEqual(count(f"{PREFIX}/tasks/"), len(list((HERE / "tasks").glob("*.json"))))
        self.assertEqual(count(f"{PREFIX}/data/"), len(list((HERE / "data").glob("*/*.json"))))
        grammar = HERE.parent.parent / "content-samples" / "grammar"
        self.assertEqual(count("content-samples/grammar/"), len(list(grammar.glob("*/*.json"))))

    def test_nothing_from_this_laptop(self):
        for name in self.names:
            with self.subTest(name=name):
                self.assertNotIn(".venv/", name)
                self.assertNotIn("__pycache__", name)
                self.assertNotIn("/build/preds", name)
                self.assertNotIn("/build/report", name)
                self.assertFalse(name.endswith(".zip"))

    def test_the_unpacked_bundle_runs_the_evaluator(self):
        with tempfile.TemporaryDirectory() as unpacked:
            with zipfile.ZipFile(self.zip_path) as z:
                z.extractall(unpacked)
            result = subprocess.run(
                [sys.executable, "evaluate.py", "--split", "valid", "--baseline", "no-change"],
                cwd=Path(unpacked) / PREFIX, capture_output=True, text=True,
            )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn(f"{len(references('valid'))} examples", result.stdout)


if __name__ == "__main__":
    unittest.main()
