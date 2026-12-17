"""Run legacy in-place fixture rebuild tests in an isolated LF checkout copy.

The tracked .gitattributes contract specifies LF. This keeps CRLF Windows working
copies and pre-existing user deletions unchanged while testing the same sources.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]


def main():
    with tempfile.TemporaryDirectory(prefix="vastfix-evaluation-tests-") as name, \
            tempfile.TemporaryDirectory(prefix="vastfix-test-inputs-") as inputs_name:
        target = Path(name).resolve()
        inputs_root = Path(inputs_name).resolve()
        if not target.is_relative_to(Path(tempfile.gettempdir()).resolve()) or not target.name.startswith("vastfix-evaluation-tests-"):
            raise ValueError("Unexpected temporary regression directory")
        if not inputs_root.is_relative_to(Path(tempfile.gettempdir()).resolve()) or not inputs_root.name.startswith("vastfix-test-inputs-"):
            raise ValueError("Unexpected temporary private test directory")
        ignore = shutil.ignore_patterns("__pycache__", ".pytest_cache", "*.pyc")
        for relative in ("evaluation/duplicate-detection", "ai-service/app", "ai-service/tests"):
            shutil.copytree(REPO / relative, target / relative, ignore=ignore)
        shutil.copy2(REPO / "ai-service/model-manifest.json", target / "ai-service/model-manifest.json")
        # The integrated AI tests import these entry points from the service root.
        # They were not present in the original data-only checkout.
        for filename in ("evaluate_classifier.py", "evaluate_multisource.py", "tune_classifier.py"):
            source = REPO / "ai-service" / filename
            if source.is_file():
                shutil.copy2(source, target / "ai-service" / filename)
        shutil.copytree(REPO / "ai-service/demo", target / "ai-service/demo")
        (target / "docs").mkdir()
        shutil.copy2(REPO / "docs/Checkpoint3_Data_Evaluation.md", target / "docs/Checkpoint3_Data_Evaluation.md")
        for file in target.rglob("*"):
            if file.is_file() and file.suffix in {".json", ".csv", ".py", ".md", ".txt"}:
                raw = file.read_bytes()
                if b"\r\n" in raw:
                    file.write_bytes(raw.replace(b"\r\n", b"\n"))
        checks = [(target, "evaluation/duplicate-detection"), (target / "ai-service", "tests")]
        statuses = []
        environment = {**os.environ, "PYTHONUTF8": "1"}
        # Software regression fixtures must not silently become a private CP4
        # holdout (or the older, immutable CP3 review version) via the shell.
        environment.pop("VASTFIX_EVAL_DATA", None)
        for number, (cwd, tests) in enumerate(checks):
            # Desktop and sandbox accounts can have different ACLs on pytest's
            # global temp root. Use only this verified, unique disposable copy.
            command = [sys.executable, "-B", "-m", "pytest", "-q", "-p", "no:cacheprovider",
                       "--basetemp", str(inputs_root / f"pytest-{number}"), tests]
            result = subprocess.run(command, cwd=cwd, check=False, env=environment)
            statuses.append({"suite": tests, "exit_code": result.returncode})
        print(json.dumps({"isolated_copy": True, "normalization": "Git LF contract", "suites": statuses}, indent=2))
        return max(s["exit_code"] for s in statuses)


if __name__ == "__main__":
    raise SystemExit(main())
