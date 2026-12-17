# CP2 Data and Evaluation

Historical CP2 data/evaluation responsibilities remain supported by the validators and regression workflows under `evaluation/duplicate-detection/checkpoint2/`. The pilot contains no contributed observations or completed independent human labels; its readiness gates remain intact.

The active dataset is now CP3 v2, coordinated and reference-reviewed by Công Thành. Its scenario review does not retroactively verify CP1/CP2 incidents or complete independent annotation. See [Checkpoint3_Data_Evaluation](Checkpoint3_Data_Evaluation.md) and the [current evaluation guideline](../evaluation/duplicate-detection/independent-evaluation/README.md).

## Retained regression contracts

The original CP1 synthetic source is kept once. A compact historical automated-reference overlay preserves 22 cases and 61 relations, including eight uncertain cases. `reference_fixture.py` loads the source plus overlay in memory; `checkpoint2/build_examples.py`, `prepare_splits.py` and `compare_methods.py` use that loader. No historical reviewer identity has been reassigned to a human.

Contribution intake still validates provenance, object/episode identity, VI/EN coverage, authorship and evidence. Annotation still requires eligible distinct reviewers, raw-label preservation, reasons/timestamps and adjudication for disagreements. UNCERTAIN remains separate. Cluster splitting reports eligible queries/candidates, exclusions and insufficient evaluation data.

Old materialized review copies, exploratory metric snapshots, generated bundles and duplicate model manifests were removed from the active tree after dependency migration. Git history preserves the historical experiments. The single current E5 manifest is `ai-service/model-manifest.json`; CP3 results are versioned independently and must not be described as a direct improvement over a different CP2 fixture/protocol.

Run the isolated regression suite from the repository root:

```powershell
.venv/Scripts/python.exe -B evaluation/duplicate-detection/independent-evaluation/run_regressions.py
```

The current CP3 handoff records full validation evidence, reference review, independent-annotation status and reproducibility commands.
