"""Real HTTP smoke and resource benchmark. Synthetic inputs, no quality claims."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import platform
import socket
import subprocess
import sys
import time

import httpx
import psutil


def verify(model_dir, output):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    env = dict(os.environ, VASTFIX_AI_RUNTIME="e5" if model_dir else "baseline")
    if model_dir:
        env["VASTFIX_EMBEDDING_DIR"] = str(model_dir.resolve())
    start = time.perf_counter()
    process = subprocess.Popen([sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", str(port)], env=env,
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        base = f"http://127.0.0.1:{port}"
        with httpx.Client(base_url=base, timeout=30) as client:
            for attempt in range(120):
                if process.poll() is not None:
                    raise RuntimeError("Server exited before readiness")
                try:
                    if client.get("/ready").status_code == 200:
                        break
                except httpx.TransportError:
                    pass
                time.sleep(0.25)
            else:
                raise RuntimeError("Readiness timeout")
            startup = time.perf_counter() - start
            payload = json.loads(Path("demo/h2-03.json").read_text(encoding="utf-8"))
            categories = [dict(code="ELECTRICAL", name_vi="Điện, đèn hỏng", name_en="Electrical, broken light"),
                          dict(code="WATER", name_vi="Nước, ống rò rỉ", name_en="Water, leaking pipe")]
            jobs = [("/classify", dict(description=text, allowed_categories=categories))
                    for text in ("Đèn hành lang không sáng", "The corridor light is broken")]
            jobs += [("/duplicates", payload), ("/v2/duplicates", payload)]
            samples = []
            def call(job):
                started = time.perf_counter()
                response = client.post(job[0], json=job[1])
                response.raise_for_status()
                return dict(endpoint=job[0], milliseconds=1000*(time.perf_counter()-started), response=response.json())
            tracked = psutil.Process(process.pid)
            def resources():
                processes = [tracked, *tracked.children(recursive=True)]
                return (sum(sum(item.cpu_times()[:2]) for item in processes),
                        sum(item.memory_info().rss for item in processes))
            cpu_before, memory = resources()
            for _ in range(5):
                samples.extend(call(job) for job in jobs)
            with ThreadPoolExecutor(max_workers=4) as pool:
                concurrent = list(pool.map(call, jobs * 3))
            cpu_after, memory = resources()
            cpu_seconds = cpu_after - cpu_before
            values = sorted(sample["milliseconds"] for sample in samples)
            result = dict(source="SYNTHETIC_SMOKE_ONLY", platform=platform.platform(), python=platform.python_version(),
                          cpu_count=os.cpu_count(), model=client.get("/health").json(), startup_seconds=startup,
                          requests=len(samples)+len(concurrent), rss_bytes=memory, cpu_seconds=cpu_seconds,
                          sequential_p50_ms=values[len(values)//2], sequential_p95_ms=values[int((len(values)-1)*0.95)],
                          concurrent_max_ms=max(sample["milliseconds"] for sample in concurrent), samples=samples)
            output.parent.mkdir(parents=True, exist_ok=True)
            output.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    finally:
        process.terminate()
        process.wait(timeout=15)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--model-dir", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    verify(args.model_dir, args.output)
