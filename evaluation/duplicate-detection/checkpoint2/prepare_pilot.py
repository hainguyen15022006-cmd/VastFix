"""Kiểm tra CSV đóng góp và import cluster đủ điều kiện vào pilot.json.

Chỉ import sau khi đủ cluster/mô tả/tiếng Anh và provenance hợp lệ. Synthetic fixture
không được import vào pilot. Scenario được giữ rõ nguồn gốc; không coi là quan sát.
"""

import argparse
import csv
import json
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEFAULT_INPUT = HERE / "dataset" / "contributions-received.csv"
DEFAULT_OUTPUT = HERE / "dataset" / "pilot.json"
REQUIRED = (
    "contributor", "cluster_id", "object_or_incident", "category_code", "exact_location",
    "location_kind", "source_reference", "data_origin", "report_id", "description",
    "language", "author", "collection_status", "verification_status",
)
ORIGINS = {"observed", "scenario", "synthetic"}


def parse_time(value):
    if not value.strip():
        return None
    try:
        parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError:
        return False
    return parsed if parsed.tzinfo is not None else False


def validate_rows(rows, minimum_clusters=10, minimum_descriptions=5, minimum_vietnamese=4):
    errors, warnings = [], []
    reports_seen, clusters = set(), defaultdict(list)
    metadata = {}
    hard_negatives = {}
    for line, raw in enumerate(rows, 2):
        row = {key: (value or "").strip() for key, value in raw.items()}
        missing = [key for key in REQUIRED if not row.get(key)]
        if missing:
            errors.append({"line": line, "code": "MISSING_FIELDS", "fields": missing})
        origin = row.get("data_origin", "").casefold()
        if origin not in ORIGINS:
            errors.append({"line": line, "code": "INVALID_DATA_ORIGIN", "value": origin})
        if origin == "synthetic":
            errors.append({"line": line, "code": "SYNTHETIC_NOT_ALLOWED_IN_PILOT"})
        if row.get("language", "").casefold() not in {"vi", "en"}:
            errors.append({"line": line, "code": "INVALID_LANGUAGE", "value": row.get("language")})
        location_kind = row.get("location_kind", "").upper()
        if location_kind not in {"INDOOR", "OUTDOOR"}:
            errors.append({"line": line, "code": "INVALID_LOCATION_KIND", "value": location_kind})
        elif location_kind == "INDOOR" and not (row.get("building") and (row.get("floor") or row.get("area"))):
            errors.append({"line": line, "code": "INSUFFICIENT_INDOOR_LOCATION"})
        if row.get("collection_status", "").upper() != "RECEIVED":
            errors.append({"line": line, "code": "NOT_RECEIVED", "value": row.get("collection_status")})
        if row.get("verification_status", "").upper() != "VERIFIED":
            errors.append({"line": line, "code": "NOT_VERIFIED", "value": row.get("verification_status")})
        observed_at = row.get("observed_at", "")
        parsed_time = parse_time(observed_at)
        if origin == "observed" and parsed_time in (None, False):
            errors.append({"line": line, "code": "OBSERVED_REQUIRES_TIMEZONE_TIMESTAMP"})
        if origin == "scenario" and observed_at:
            errors.append({"line": line, "code": "SCENARIO_MUST_NOT_CLAIM_OBSERVATION_TIME"})
        if row.get("report_id"):
            if row["report_id"] in reports_seen:
                errors.append({"line": line, "code": "DUPLICATE_REPORT_ID", "report_id": row["report_id"]})
            reports_seen.add(row["report_id"])
        cid = row.get("cluster_id", "")
        if cid:
            clusters[cid].append(row)
            signature = tuple(row.get(key, "") for key in (
                "contributor", "object_or_incident", "building", "floor", "area",
                "location_kind", "exact_location", "source_reference", "data_origin", "author",
            ))
            if cid in metadata and metadata[cid] != signature:
                errors.append({"line": line, "code": "INCONSISTENT_CLUSTER_METADATA", "cluster_id": cid})
            metadata[cid] = signature
            negative = row.get("difficult_negative_cluster_id", "")
            if negative:
                if cid in hard_negatives and hard_negatives[cid] != negative:
                    errors.append({"line": line, "code": "INCONSISTENT_HARD_NEGATIVE", "cluster_id": cid})
                hard_negatives[cid] = negative
    if len(clusters) < minimum_clusters:
        errors.append({"code": "INSUFFICIENT_CLUSTERS", "actual": len(clusters), "required": minimum_clusters})
    for cid, items in clusters.items():
        if len(items) < minimum_descriptions:
            errors.append({"code": "INSUFFICIENT_DESCRIPTIONS", "cluster_id": cid,
                           "actual": len(items), "required": minimum_descriptions})
        if not any(row.get("language", "").casefold() == "en" for row in items):
            errors.append({"code": "MISSING_ENGLISH_DESCRIPTION", "cluster_id": cid})
        vi_count = sum(row.get("language", "").casefold() == "vi" for row in items)
        if vi_count < minimum_vietnamese:
            errors.append({"code": "INSUFFICIENT_VIETNAMESE_DESCRIPTIONS", "cluster_id": cid,
                           "actual": vi_count, "required": minimum_vietnamese})
        if cid not in hard_negatives:
            errors.append({"code": "MISSING_HARD_NEGATIVE_REFERENCE", "cluster_id": cid})
    for cid, negative in hard_negatives.items():
        if negative == cid or negative not in clusters:
            errors.append({"code": "INVALID_CLUSTER_REFERENCE", "cluster_id": cid, "reference": negative})
    return {
        "status": "VALID" if not errors else "INVALID",
        "cluster_count": len(clusters), "report_count": sum(map(len, clusters.values())),
        "origin_counts": dict(Counter(row.get("data_origin", "").casefold() for values in clusters.values() for row in values)),
        "errors": errors, "warnings": warnings, "_clusters": clusters, "_hard_negatives": hard_negatives,
    }


def materialize(result, dataset_version):
    clusters, reports = [], []
    hard_negatives = result["_hard_negatives"]
    for cid in sorted(result["_clusters"]):
        rows = result["_clusters"][cid]
        first = rows[0]
        clusters.append({
            "cluster_id": cid,
            "object_or_incident": first["object_or_incident"],
            "location": {
                "kind": first["location_kind"].upper(),
                "building": first.get("building") or None, "floor": first.get("floor") or None,
                "area": first.get("area") or None, "detail": first["exact_location"],
            },
            "source": first["source_reference"],
            "source_reference": first["source_reference"],
            "observed_at": first.get("observed_at") or None,
            "data_origin": first["data_origin"].casefold(), "author": first["author"],
            "independent_reviewers": [], "adjudicator": None,
            "collection_status": first["collection_status"].upper(),
            "verification_status": first["verification_status"].upper(),
            "difficult_negative_cluster_id": hard_negatives[cid],
        })
        for row in rows:
            reports.append({
                "report_id": row["report_id"], "cluster_id": cid,
                "description": row["description"], "language": row["language"].casefold(),
                "category_code": row["category_code"],
                "description_origin": row["data_origin"].casefold(),
                "source_reference": row["source_reference"],
                "author": row["author"], "created_at": row.get("observed_at") or None,
            })
    return {"schema_version": 1, "dataset_version": dataset_version,
            "clusters": clusters, "reports": reports, "cases": []}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=DEFAULT_INPUT)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--dataset-version", default="cp2-pilot-v1")
    parser.add_argument("--minimum-clusters", type=int, default=10)
    parser.add_argument("--minimum-descriptions", type=int, default=5)
    parser.add_argument("--minimum-vietnamese", type=int, default=4)
    args = parser.parse_args()
    with args.input.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        missing_columns = sorted(set(REQUIRED) - set(reader.fieldnames or []))
        if missing_columns:
            result = {"status": "INVALID", "errors": [{"code": "MISSING_COLUMNS", "fields": missing_columns}]}
        else:
            result = validate_rows(reader, args.minimum_clusters, args.minimum_descriptions, args.minimum_vietnamese)
    public = {key: value for key, value in result.items() if not key.startswith("_")}
    print(json.dumps(public, ensure_ascii=False, indent=2))
    if result["status"] != "VALID":
        raise SystemExit(2)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(materialize(result, args.dataset_version), ensure_ascii=False, indent=2) + "\n",
                           encoding="utf-8")
    print(f"Imported {result['cluster_count']} clusters / {result['report_count']} reports to {args.output}")


if __name__ == "__main__":
    main()
