"""Evaluate a frozen classifier on a labeled JSON list without changing thresholds."""
import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path

from app.classification import classify, load_prototypes
from app.ranking import LexicalScorer
from app.schemas import ClassifyRequest


def evaluate(rows, scorer, threshold, margin, prototypes=None):
    confusion = Counter()
    labels = set()
    for row in rows:
        request = ClassifyRequest.model_validate(row["request"])
        expected = row["expected_category"]
        allowed = {category.code for category in request.allowed_categories}
        if expected is not None and expected not in allowed:
            raise ValueError("Expected category must be allowed")
        labels.update(allowed)
        predicted = classify(request, scorer, threshold, margin, prototypes).category_code
        confusion[(expected, predicted)] += 1
    f1 = []
    for label in sorted(labels):
        tp = confusion[(label, label)]
        fp = sum(count for (actual, predicted), count in confusion.items() if predicted == label and actual != label)
        fn = sum(count for (actual, predicted), count in confusion.items() if actual == label and predicted != label)
        denominator = 2 * tp + fp + fn
        f1.append(2 * tp / denominator if denominator else 0.0)
    count = len(rows)
    return dict(n=count, macro_f1=sum(f1)/len(f1) if f1 else None,
                coverage=sum(n for (_, predicted), n in confusion.items() if predicted is not None)/count if count else None,
                confusion=[dict(actual=a, predicted=p, count=n) for (a,p),n in confusion.items()])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("dataset", type=Path)
    parser.add_argument("--model-dir", type=Path)
    parser.add_argument("--threshold", type=float, default=0.85)
    parser.add_argument("--margin", type=float, default=0.08)
    parser.add_argument("--prototypes", type=Path)
    args = parser.parse_args()
    if not 0 <= args.threshold <= 1 or not 0 <= args.margin <= 1:
        parser.error("threshold and margin must be in [0,1]")
    scorer = LexicalScorer()
    if args.model_dir:
        from app.embedding import E5Scorer
        scorer = E5Scorer(args.model_dir)
    raw = args.dataset.read_bytes()
    rows = json.loads(raw)
    prototypes = load_prototypes(args.prototypes) if args.prototypes else {}
    result = dict(model_version=scorer.version, dataset_sha256=hashlib.sha256(raw).hexdigest(),
                  threshold=args.threshold, margin=args.margin,
                  prototypes_sha256=hashlib.sha256(json.dumps(prototypes, sort_keys=True, ensure_ascii=False).encode()).hexdigest(),
                  overall=evaluate(rows, scorer, args.threshold, args.margin, prototypes),
                  languages={language: evaluate([r for r in rows if r["language"] == language], scorer, args.threshold, args.margin, prototypes)
                             for language in sorted({r["language"] for r in rows})})
    print(json.dumps(result, ensure_ascii=False, indent=2))
