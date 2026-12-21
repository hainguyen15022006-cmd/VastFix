"""Benchmark isolated local or target-host AI on synthetic requests, with a verified mode."""
import argparse
from copy import deepcopy
import json
from math import ceil
from pathlib import Path
import platform
import subprocess
import sys
from time import perf_counter, sleep
from uuid import NAMESPACE_URL, uuid4, uuid5

import httpx


def percentile(samples, percent):
    return round(sorted(samples)[ceil(len(samples) * percent / 100) - 1], 3)


def query(payload, report_count, tag):
    request = deepcopy(payload)
    request["request_id"] = str(uuid4())
    request["query"]["description"] += f" · kiểm thử {tag}"
    sources = request["candidates"]
    request["candidates"] = [dict(sources[i % len(sources)],
        report_id=str(uuid5(NAMESPACE_URL, f"cp5-report-{i}")),
        issue_id=str(uuid5(NAMESPACE_URL, f"cp5-issue-{i // 4}")),
        description=f"{sources[i % len(sources)]['description']} · nguồn {i} · {tag}")
        for i in range(report_count)]
    return request


def benchmark(args):
    if not 1 <= args.samples <= 200 or not 1 <= args.candidates <= 200:
        raise ValueError("Samples and candidates must be between 1 and 200")
    fixture = Path(__file__).parent / "demo/h2-03.json"
    payload = json.loads(fixture.read_text(encoding="utf-8"))
    expected = {"e5": "multilingual-e5-small-q8-v1", "baseline": "baseline-v1"}[args.mode]
    run_id = uuid4().hex
    started = perf_counter()
    process = subprocess.Popen(args.start) if args.start else None
    try:
        with httpx.Client(base_url=args.url, timeout=args.timeout, follow_redirects=False) as client:
            deadline = perf_counter() + args.timeout
            while True:
                try:
                    response = client.get("/ready", timeout=2)
                    if response.status_code == 200:
                        assert response.json()["model_version"] == expected, response.text
                        break
                except httpx.TransportError:
                    pass
                if perf_counter() >= deadline or (process and process.poll() is not None):
                    raise RuntimeError("The expected AI service did not become ready")
                sleep(.25)
            startup = round(perf_counter() - started, 3) if process else None

            def measured(path, body):
                start = perf_counter()
                answer = client.post(path, json=body)
                elapsed = 1000 * (perf_counter() - start)
                answer.raise_for_status()
                assert answer.json()["model_version"].startswith(expected + ":"), answer.text
                return elapsed

            categories = [{"code": "ELECTRICAL", "name_vi": "Điện", "name_en": "Electrical"}]
            jobs = {"classification": ("/classify", lambda tag: dict(description=f"Den hanh lang hong {tag}", allowed_categories=categories)),
                    "duplicates_v2": ("/v2/duplicates", lambda tag: query(payload, args.candidates, tag))}
            results = {}
            for name, (route, make) in jobs.items():
                cold = [measured(route, make(f"{run_id}-{i}")) for i in range(args.samples)]
                warm_body = make(f"{run_id}-warm")
                measured(route, warm_body)
                warm = [measured(route, warm_body) for _ in range(args.samples)]
                results[name] = {state: {"p50_ms": percentile(values, 50), "p95_ms": percentile(values, 95)}
                                 for state, values in [("unique_text", cold), ("repeated_text", warm)]}
            result = dict(source="SYNTHETIC_RUNTIME_ONLY", mode=args.mode, model_version=expected,
                          environment=args.environment, hardware=args.hardware, commit=args.commit,
                          client_platform=platform.platform(), startup_seconds=startup, samples_per_series=args.samples,
                          candidates=args.candidates, issues=ceil(args.candidates / 4), timings=results)
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    finally:
        if process and process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:18175")
    parser.add_argument("--mode", choices=("e5", "baseline"), required=True)
    parser.add_argument("--environment", required=True)
    parser.add_argument("--hardware", required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--samples", type=int, default=20)
    parser.add_argument("--candidates", type=int, default=50)
    parser.add_argument("--timeout", type=float, default=90)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--start", nargs=argparse.REMAINDER, help="Optional foreground server command, as the last flag")
    benchmark(parser.parse_args())
