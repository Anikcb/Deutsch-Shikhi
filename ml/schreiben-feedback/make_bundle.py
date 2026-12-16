"""Packs everything the Colab notebook needs into one zip.

    python make_bundle.py          # → build/schreiben-colab.zip, upload it to Colab

Rebuilds build/{train,valid,test}.jsonl first (so it fails if any example fails the checker),
then zips the code, rules, tasks, examples and grammar lessons at their repository-relative
paths, so the code finds them in Colab exactly as it does here.
"""

from __future__ import annotations

import sys
import zipfile
from pathlib import Path

from build_dataset import BuildError, build
from check_feedback import GRAMMAR_DIR, example_paths

HERE = Path(__file__).parent
ROOT = HERE.parent.parent
PREFIX = HERE.relative_to(ROOT).as_posix()  # ml/schreiben-feedback
OUT = HERE / "build" / "schreiben-colab.zip"


def bundle_files() -> list[Path]:
    files = sorted(HERE.glob("*.py")) + [HERE / "schreiben.schema.json", HERE / "RUBRIC.md", HERE / "requirements.txt"]
    files += sorted((HERE / "tasks").glob("*.json"))
    files += example_paths()
    files += [HERE / "build" / f"{split}.jsonl" for split in ("train", "valid", "test")]
    files += sorted(GRAMMAR_DIR.glob("*/*.json"))
    return files


def make_bundle(out: Path = OUT) -> list[str]:
    """Write the zip and return the names in it."""
    build(example_paths())
    names = []
    out.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for path in bundle_files():
            name = path.resolve().relative_to(ROOT.resolve()).as_posix()
            z.write(path, name)
            names.append(name)
    return names


def main() -> int:
    try:
        names = make_bundle()
    except BuildError as error:
        print(error)
        return 1
    print(f"{len(names)} files → {OUT} ({OUT.stat().st_size // 1024} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
