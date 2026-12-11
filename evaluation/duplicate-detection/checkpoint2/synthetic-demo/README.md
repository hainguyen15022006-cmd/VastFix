# Synthetic regression exercise

`scenarios.json` is a compact fictional specification used by CP2 regression tests. It is not an observed campus dataset or independent human annotation. Its original source provenance remains available in Git and the specification.

Generate a disposable exercise with `../build_synthetic_pack.py --output EXPLICIT_TEMP_DIRECTORY`, then run `../benchmark_synthetic.py --exercise-dir EXPLICIT_TEMP_DIRECTORY --output TEMP_RESULT`. The exporter produces blank reviewer packets; tests verify 10 clusters, 50 descriptions, 132 reference relations and uncertainty/recurrence behavior.

Generated copies, ZIP bundles, filled proposal drafts and historical metric snapshots are not tracked. `../check_synthetic_reviews.py --plan PRIVATE_PLAN --reviews-dir PRIVATE_RETURNS --output PRIVATE_REPORT` validates actual returned inputs without reading an answer key. It rejects automated proposals even when names/timestamps are changed.

For the active human-reviewed CP3 dataset and independent annotation workflow, see [the current guideline](../../independent-evaluation/README.md).
