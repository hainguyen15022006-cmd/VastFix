# Evaluation

The active CP3 workflow is [independent-evaluation](independent-evaluation/README.md). It uses the human-reviewed reference dataset coordinated by Công Thành, private full evaluation data, dev-only model inputs and aggregate results. Independent double annotation and field occurrence evidence remain separate requirements.

## CP1/CP2 regression assets retained

- `dataset.json` and `build_dataset.py`: one reproducible synthetic CP1 source fixture, with original IDs and provenance preserved. Its historical provenance identifier remains unchanged; it is not a current human review.
- `reference-relations.json` and `reference_fixture.py`: one small label overlay, imported from historical automated reference decisions at commit `46a67b9`. It preserves the 22 cases/61 relations, including eight uncertain cases, without another full dataset copy or false human authorship.
- `evaluate.py`, `test_dataset.py` and `test_reference_fixture.py`: source integrity, candidate eligibility, API contract, uncertainty and human-label separation regressions. Four meaningful review-snapshot tests were migrated to the overlay workflow.
- `checkpoint2/`: contribution/annotation validators, pilot workflow and regression exercise generators. Historical output bundles are regenerated only when needed, not retained as active evidence.
- The single pinned E5 manifest is `../../ai-service/model-manifest.json`; model weights remain outside Git.

```powershell
.venv/Scripts/python.exe -B evaluation/duplicate-detection/independent-evaluation/run_regressions.py
.venv/Scripts/python.exe -B evaluation/duplicate-detection/checkpoint2/prepare_splits.py --output "$env:TEMP/cp2-fixture-split.json"
.venv/Scripts/python.exe -B evaluation/duplicate-detection/checkpoint2/build_examples.py --output "$env:TEMP/cp2-examples.json"
.venv/Scripts/python.exe -B evaluation/duplicate-detection/checkpoint2/compare_methods.py --skip-api --output "$env:TEMP/cp2-fixture-comparison.json"
```

November intermediate review reports, duplicate materialized data, old metric snapshots and a duplicate model manifest were removed. Their original contents remain in Git history; no historical automated reviewer was renamed to a human. Current CP3 results must not be compared as a direct improvement against those different fixtures/protocols.
