"""Run legacy in-place fixture rebuild tests in an isolated LF checkout copy.

The tracked .gitattributes contract specifies LF. This keeps CRLF Windows working
copies and pre-existing user deletions unchanged while testing the same sources.
"""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]


def main():
    with tempfile.TemporaryDirectory(prefix="vastfix-evaluation-tests-") as name:
        target = Path(name).resolve()
        if not target.is_relative_to(Path(tempfile.gettempdir()).resolve()) or not target.name.startswith("vastfix-evaluation-tests-"):
            raise ValueError("Unexpected temporary regression directory")
        ignore = shutil.ignore_patterns("__pycache__", ".pytest_cache", "*.pyc")
        for relative in ("evaluation/duplicate-detection", "ai-service/app", "ai-service/tests"):
            shutil.copytree(REPO / relative, target / relative, ignore=ignore)
        shutil.copy2(REPO / "ai-service/model-manifest.json", target / "ai-service/model-manifest.json")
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
        for cwd, tests in checks:
            command = [sys.executable, "-B", "-m", "pytest", "-q", "-p", "no:cacheprovider", tests]
            result = subprocess.run(command, cwd=cwd, check=False)
            statuses.append({"suite": tests, "exit_code": result.returncode})
        print(json.dumps({"isolated_copy": True, "normalization": "Git LF contract", "suites": statuses}, indent=2))
        return max(s["exit_code"] for s in statuses)


if __name__ == "__main__":
    raise SystemExit(main())
