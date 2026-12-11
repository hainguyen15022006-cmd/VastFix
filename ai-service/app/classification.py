"""Category-name prototypes with explicit abstention and reproducible configuration."""
from math import isfinite
import hashlib
import json

from .schemas import ClassifyRequest, ClassifyResponse


def classify(request: ClassifyRequest, scorer, threshold: float, margin: float, prototypes_by_code=None):
    bank = prototypes_by_code or {}
    checksum = hashlib.sha256(json.dumps(bank, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]
    version = f"{scorer.version}:classify-v1:t{threshold}:m{margin}:p{checksum}"
    empty = ClassifyResponse(model_version=version)
    if not request.allowed_categories:
        return empty
    groups = [(category.name_vi, category.name_en, *bank.get(category.code, [])) for category in request.allowed_categories]
    prototypes = [text for group in groups for text in group]
    scores = scorer.similarities(request.description, prototypes)
    if len(scores) != len(prototypes) or any(not isfinite(s) or not 0 <= s <= 1 for s in scores):
        raise ValueError("Invalid classifier scores")
    ranked = []
    offset = 0
    for category, group in zip(request.allowed_categories, groups, strict=True):
        ranked.append((max(scores[offset:offset + len(group)]), category.code))
        offset += len(group)
    ranked.sort(key=lambda item: (-item[0], item[1]))
    best, code = ranked[0]
    second = ranked[1][0] if len(ranked) > 1 else 0.0
    if best < threshold or best - second < margin:
        return empty
    return ClassifyResponse(category_code=code, confidence=best, model_version=version)


def load_prototypes(path):
    bank = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(bank, dict) or len(bank) > 20:
        raise ValueError("Prototype bank must map up to 20 category codes")
    for code, texts in bank.items():
        if not code or not isinstance(texts, list) or not 1 <= len(texts) <= 20:
            raise ValueError("Each category needs 1-20 prototypes")
        if any(not isinstance(text, str) or not text.strip() or len(text) > 500 for text in texts):
            raise ValueError("Invalid prototype text")
    return bank
