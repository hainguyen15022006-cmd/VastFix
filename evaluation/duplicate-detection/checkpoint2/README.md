# CP2 regression and contribution workflow

CP2 functionality remains available for regression and real contribution intake. The current CP3 dataset/review/evaluation is documented in [independent-evaluation](../independent-evaluation/README.md).

## Retained functionality

- `prepare_pilot.py`, `pilot_workflow.py`, `evaluate_pilot.py`: validate contributed clusters, build blind packets, preserve raw labels, finalize validated annotations and evaluate. The existing pilot is empty; CP3 scenario reference review does not create CP2 observations or independent labels.
- `prepare_contribution_templates.py`, `prepare_pilot.py`, `dataset/pilot.schema.json`, contribution templates/status and `labels-raw/`: input contracts and genuine human contribution gates.
- `validate_labels.py`, `agreement.py`, adjudication template: author separation, two reviewers, missing/uncertain labels, reasons/timestamps, disagreement handling and agreement.
- `prepare_splits.py`, `build_examples.py`, `compare_methods.py`: load the original CP1 source through `../reference_fixture.py` plus its minimal historical label overlay. No duplicate materialized dataset is required.
- `build_synthetic_pack.py`, `benchmark_synthetic.py`, `check_synthetic_reviews.py` and `synthetic-demo/scenarios.json`: disposable synthetic regression exercises. They do not establish human annotation or occurrence.

Tests cover cluster leakage, weak evaluation sample reporting, equal candidate sets, uncertainty, forged proposal rejection, eligibility and API behavior. Exercise-export tests use temporary output rather than tracked generated files. Obsolete filled proposal generation was removed; its meaningful non-human/forgery assertions remain in `test_synthetic_pack.py`.

## Optional commands

From repository root, use the existing `.venv`:

```powershell
.venv/Scripts/python.exe -B evaluation/duplicate-detection/independent-evaluation/run_regressions.py
.venv/Scripts/python.exe -B evaluation/duplicate-detection/checkpoint2/build_synthetic_pack.py --output "$env:TEMP/vastfix-cp2-exercise"
.venv/Scripts/python.exe -B evaluation/duplicate-detection/checkpoint2/benchmark_synthetic.py --exercise-dir "$env:TEMP/vastfix-cp2-exercise" --output "$env:TEMP/cp2-exercise-metrics.json"
# For actual returned independent files:
# .venv/Scripts/python.exe checkpoint2/check_synthetic_reviews.py --plan PRIVATE_PLAN --reviews-dir PRIVATE_RETURNS --output PRIVATE_REPORT
```

Use full repository-relative script paths for the last commented example. Do not distribute reference specifications or answers before independent review. Generated forms, exercise bundles and exploratory results are excluded from source control. Preserve any actual participant submissions outside the shared repository.

`DUPLICATE` means the same object and failure episode. `NOT_DUPLICATE` requires enough information to exclude that identity. Missing and `UNCERTAIN` decisions remain separate; automated/reference proposals cannot become human labels by changing names or timestamps. See [provenance requirements](provenance/README.md).
