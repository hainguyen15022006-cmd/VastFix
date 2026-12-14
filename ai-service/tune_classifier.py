"""Select threshold/margin on an explicitly declared development split."""
import argparse
import hashlib
import json
from pathlib import Path

from app.classification import load_prototypes
from app.ranking import LexicalScorer
from evaluate_classifier import evaluate


def tune(rows, scorer, prototypes):
    if not rows or any(row.get("split") != "dev" or not row.get("cluster_id") for row in rows):
        raise ValueError("Tuning requires nonempty dev rows with cluster_id")
    measurements = []
    for threshold in (0.35, 0.5, 0.65, 0.75, 0.8, 0.85, 0.9, 0.95):
        for margin in (0.02, 0.04, 0.08, 0.12):
            result = evaluate(rows, scorer, threshold, margin, prototypes)
            measurements.append(dict(threshold=threshold, margin=margin, **result))
    best = max(measurements, key=lambda item: (item["macro_f1"], item["threshold"], item["margin"]))
    return dict(selected=best, trials=measurements)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("dataset", type=Path)
    parser.add_argument("--prototypes", type=Path)
    parser.add_argument("--model-dir", type=Path)
    args = parser.parse_args()
    raw = args.dataset.read_bytes()
    bank = load_prototypes(args.prototypes) if args.prototypes else {}
    scorer = LexicalScorer()
    if args.model_dir:
        from app.embedding import E5Scorer
        scorer = E5Scorer(args.model_dir)
    result = tune(json.loads(raw), scorer, bank)
    result.update(dataset_sha256=hashlib.sha256(raw).hexdigest(), model_version=scorer.version,
                  prototypes_sha256=hashlib.sha256(json.dumps(bank, sort_keys=True, ensure_ascii=False).encode()).hexdigest())
    print(json.dumps(result, ensure_ascii=False, indent=2))
