"""Build and verify dedicated disposable containers without touching shared services."""
import json
from pathlib import Path
import subprocess
import time
import uuid

import httpx


def docker(*args):
    return subprocess.check_output(["docker", *args], text=True).strip()


def check(model_path):
    image = "vastfix-ai-cp34-local"
    subprocess.run(["docker", "build", "-t", image, "--build-arg", "AI_REQUIREMENTS=requirements-embedding.txt", "."], check=True)
    results = {"image": docker("image", "inspect", image, "--format", "{{.Id}}"), "source": "SYNTHETIC_SMOKE_ONLY"}
    payload = json.loads(Path("demo/h2-03.json").read_text(encoding="utf-8"))
    classification = dict(description="Đèn bị hỏng", allowed_categories=[dict(code="E", name_vi="Điện", name_en="Electrical")])
    for mode in ("e5", "missing"):
        name = "vastfix-ai-cp34-" + uuid.uuid4().hex[:10]
        command = ["run", "-d", "--name", name, "-p", "127.0.0.1::8000", "-e", "VASTFIX_AI_RUNTIME=e5", "-e", "VASTFIX_EMBEDDING_DIR=/model"]
        if mode == "e5":
            command += ["--mount", f"type=bind,source={model_path.resolve()},target=/model,readonly"]
        docker(*command, image)
        try:
            port = docker("port", name, "8000/tcp").split(":")[-1]
            with httpx.Client(base_url=f"http://127.0.0.1:{port}", timeout=30) as client:
                def wait_ready():
                    current_port = docker("port", name, "8000/tcp").split(":")[-1]
                    for _ in range(120):
                        try:
                            response = httpx.get(f"http://127.0.0.1:{current_port}/ready", timeout=2)
                            if response.status_code == (200 if mode == "e5" else 503):
                                return response.json()
                        except httpx.TransportError:
                            pass
                        time.sleep(.25)
                    raise RuntimeError("Container readiness timeout")
                health = wait_ready()
                statuses = {}
                for route, body in (("/classify", classification), ("/v2/duplicates", payload), ("/duplicates", payload)):
                    response = client.post(route, json=body)
                    assert response.status_code == (200 if mode == "e5" else 503), response.text
                    statuses[route] = response.status_code
                docker("restart", name)
                wait_ready()
                results[mode] = dict(health=health, statuses=statuses, restart="PASS")
        finally:
            docker("rm", "-f", name)
    Path("evaluation/checkpoint34/docker.json").write_text(json.dumps(results, indent=2), encoding="utf-8")


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("model", type=Path)
    check(parser.parse_args().model)
