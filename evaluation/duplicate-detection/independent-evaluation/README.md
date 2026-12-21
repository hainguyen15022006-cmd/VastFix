# Independent data and evaluation

## CP5 final configuration audit

See [CP5 report and handoff](../../../docs/Checkpoint5_Data_Evaluation.md). `final_review.py` prepares a new external package, consolidates observation reviews and validates independent pair labels. `final_benchmark.py` runs the actual pinned CP5 E5 implementation on previously exposed CP4 scenarios. Final safe aggregates are under `results/cp5-config-audit-v7/`; historical CP3/CP4 outputs are preserved.

The primary replay has 54 structured-location queries / 45 positive queries; the 58-query compatibility replay retains the incomplete-location diagnostics. E5 max has R@5 1.0000 and reference precision 108/256. The proposed seed-name classifier at `.85/.08` abstains on 58/58. These are scenario results, with no independently labelled or physically verified test queries.

All 25 VF-OBS forms remain PENDING because original content is missing. No observation-to-benchmark mapping or human decision is invented. The full workbook and coordinator ZIP contain answers and stay outside every Git worktree. Two blind pair workbooks have blank labels; reviewer eligibility must be confirmed before distributing them. See the report for actual import/consolidation and reproduction commands.

`export_review.mjs --final-package` reuses the existing complete-workbook exporter. `--blind-pairs` exports a packet without answer keys; `--labels-to-csv` imports its explicit reviewer fields and preserves original XLSX bytes by hash. Existing output files are rejected. `--refine-review EXISTING_XLSX --final-package PRIVATE_PACKAGE` preserves prior workbook decisions and adds the scoped CP5 context. `final_review.py --manager-workbook SAVED_XLSX --package PRIVATE_PACKAGE` imports actual manager trials with raw-byte preservation and immutable history. Technical validation is recorded separately from human decisions. Optional `plot_results.py` exports measured charts directly to an external directory.

## Current CP4 workflow

CP4 technical implementation extends this package. The private `vastfix-cp4-scenario-reference-v1` has 25 scenario clusters / 158 reports, including 9 new clusters awaiting human review. All CP3 data is exposed dev; the new scenario holdout is preliminary. Independent human labels and physical observations remain pending.

See [CP4 data card, protocol, results and reproduction](../../../docs/Checkpoint4_Data_Evaluation.md). Current safe aggregates: `results/multisource/`. Full data, answer keys, reviewer inputs and workbook remain outside Git. `run_evaluation.py` selects the protocol from the dataset evaluation phase. `workflow.py seal` / `check-artifacts` handle versioned manifests.

The shared dev exports and public assignment matrix now describe CP4. The CP3 sections and aggregate results below are historical; reproduce them from published commit `46bedea` with a copy of the original private package.

## Historical CP3 record

Owner, coordinator and reference reviewer: **Công Thành**. Current dataset: `vastfix-cp3-reviewed-reference-v2`, reviewed on **2026-12-11**, outcome `ACCEPTED_WITH_CORRECTIONS`. The actual review covers plausibility, VI/EN quality, category consistency, reference relationships, hard negatives, sources and dataset consistency. The attestation supplies a date, not a signature timestamp.

## Data card

- 16 clusters, each 4 VI + 2 EN descriptions: 96 linked records and 4 incomplete reports, **100 total (66 VI / 34 EN)**.
- ELECTRICAL 5 clusters, PLUMBING 5, HVAC 3, CIVIL 3. Codes are existing provisional CP1 codes accepted by the request-defined AI taxonomy; final production taxonomy approval remains with the team.
- A21 8 clusters, 2H 8. A21 learning clusters use floors 4–8. The non-learning restroom on floor 3 is unchanged. All 2H floors are unchanged; artificial display wording was removed.
- Source type stays **SCENARIO** for all records. All 116 cluster/description records have `ACCEPT_AS_REALISTIC_SCENARIO`; occurrence remains `UNVERIFIED`, with no observation evidence.
- Stable incident/description IDs and all 26 reference pairs are preserved. The split remains 8 dev / 8 preliminary test clusters, 50 descriptions each, seed `3012026`. Previously exposed source scenarios stay dev-only.
- Human reference review is complete. Independent double annotation is pending. Human kappa is **NOT_RUN**.

## Storage and access

The shared package contains schema, minimal source registry, review attestation, coordination matrix, dev-only inputs, evaluators, tests and aggregate results. Full dataset, split membership, private ID mapping, blind packets, raw submissions, detailed predictions and case analysis belong in an **authorized folder outside the repository**. Set `VASTFIX_EVAL_DATA` to its `dataset.json`; the CLI rejects full evaluation data inside the shared repository.

Only `dev/classification.json` and `dev/prototypes.json` are tuning inputs for Thành Lê. Do not send the full private package or review workbook to model developers or blind reviewers. The full v1 dataset was previously tracked at commit `46a67b9`; moving current files cannot erase that exposure or make the observed test an untouched holdout. Reviewers must confirm `NO_REFERENCE_ACCESS` before their submissions can count as independent. If they have seen answers, collect a new eligible round later.

`annotations/reference-review.json` records the completed review without a false independent-annotation claim. `annotations/assignments.csv` is the public batch coordination matrix. Private assignments cover each cluster; reviewer templates contain blank decisions, names, timestamps and blindness confirmations.

| Visible blind batch | Reviewer 1 | Reviewer 2 | Adjudicator if disagreement |
|---|---|---|---|
| A21: 8 clusters, 50 descriptions including incomplete reports | Dương | Sơn | Hoàng Anh |
| 2H: 8 clusters, 50 descriptions including incomplete reports | Chúc | Hoàng Anh | Dương |

Công Thành owns data/reference review and evaluation. Hải Anh confirms campus/category/business-rule definitions. Chúc also reviews lifecycle/recurrence rules. Thành Lê develops the model using dev data only. Hoàng Anh supports integrity/reproduction/QA. Assignments do not imply any of these reviews are completed.

## Annotation guideline

**DUPLICATE:** the same physical equipment and failure episode. Different language, wording or repeated reports while unresolved do not create a new incident.

**NON_DUPLICATE:** enough evidence establishes different objects or separate failure episodes. Two taps in one area differ. A repaired lamp that works normally and later fails has a new episode. A handle and lower hinge can be distinct component failures when the reference explicitly establishes this.

**UNCERTAIN:** object, location or episode cannot be established. Similar wording, category, nearby time or shared floor alone is insufficient. Never convert uncertainty or missing decisions into negative labels.

Preserve report meaning, equipment identity and natural VI/EN, including informal and unaccented text. Provenance and event-time simulation belong in metadata rather than ordinary report text. Accepting scenario plausibility does not establish physical occurrence; `VERIFIED_OBSERVATION` requires evidence.

1. Send each assigned reviewer only their building's `blind-BUILDING.json`, their own `reviewer-BUILDING-N.csv`, and this guideline. Submit through separate channels. Never send reference IDs, mappings, the other submission or the private workbook.
2. Enter `GROUPED` with a local group ID, or `UNCERTAIN` with no group. Supply an actual reason, identity, timezone timestamp and `blindness_confirmation=NO_REFERENCE_ACCESS`. Keep the prefilled dataset checksum unchanged. Blank decision rows remain missing; a mismatched version hash is rejected.
3. Run `workflow.py annotations`. Validation checks assignments, author/coordinator separation, source IDs and timestamps; exact submitted bytes are archived by hash outside Git.
4. Each clustering becomes unordered same/different/uncertain relations. Kappa uses overlapping relations **before adjudication**, separately for each reviewer pair/building batch. Arbitrary group names are not compared; missing relations are excluded. Derived pairs are dependent, so small/skewed samples limit kappa.
5. The assigned third reviewer adjudicates actual disagreements only, with reasons and time. Raw labels remain unchanged; contradictory duplicate-equivalence chains are rejected.

## Evaluation protocol

The adapter uses Thành Lê's CP3 classifier/evaluator/scorer at `c3e56e8e57e8e258b57f2e695099d51b706f2e66`. Model: `Xenova/multilingual-e5-small`, quantized CPU, revision `761b726dd34fb83930e26aab4e9ac3899aa1fa78`. Model file checksums are consolidated in `ai-service/model-manifest.json`.

The v1 dev-selected classification settings are carried forward: lexical `.95/.12`, E5 `.90/.02` threshold/margin. Corrected dev texts rebuild prototypes; no threshold, margin, split or label was selected from the observed test. Defaults `.85/.08` are reported separately. Dev resubstitution and leave-one-cluster-out dev diagnostics expose prototype overfitting without selecting a new test-based configuration.

All methods receive identical query/candidate sets. Scope is same building. Exclude self, future candidates, currently closed episodes and active merged sources. Do not exclude a different floor merely because it is a hard negative. Eligibility and semantic relationship are separate. Repair/recurrence examples remain dev-only; test aggregate metrics do not include those examples.

Query category is the frozen dev-trained **E5 prediction**, with lexical fallback if E5 cannot run, never the gold query category. Candidate categories represent backend metadata. Report location-only as a separate control; location/category uses `.8 * location + .2 * predicted-category equality`. TF-IDF reuses CP2. E5 uses the owner's existing ranking weights.

Recall@3/@5 divide retrieved positives by **all eligible positives**, averaged across eligible queries. MRR is truncated at 5. Rankings precede threshold; top-five suggestions use the unchanged `.35` threshold. Precision excludes UNCERTAIN selections and reports known/unknown denominators. No-positive, no-candidate and no-suggestion counts remain visible. Language protocols filter candidate/query language, with N/A for absent eligible groups.

Classification includes every test example and abstention. Known-category abstentions count as false negatives. Correct abstention on a category-null incomplete reference counts as correct. Accuracy, four-class macro-F1, confusion with abstain, coverage and accepted-prediction accuracy are distinct. The four incomplete references retain their reviewed category-null targets; the light-specific incomplete report can reasonably receive ELECTRICAL, so that abstention target is a reference-policy limitation, not conclusive evidence of a model error.

`results/metrics.json`, `ranking-metrics.csv` and `error-analysis.md` are current aggregate outputs. Detailed errors and candidate IDs stay private. Reference precision reflects Công Thành's single reference review; `human_precision_at_threshold` is reserved for future validated independent relations. `--annotation-report` revalidates the original submissions and never fills missing relations with reference answers.

## Reproduce in Windows PowerShell

An authorized evaluator needs the private v2 package, pinned model files and pinned AI checkout. A shared checkout alone supports software regression tests, not reconstruction of confidential test answers. No service or Docker is needed for in-process evaluation.

```powershell
$env:PYTHONUTF8 = '1'
$pkg = 'evaluation/duplicate-detection/independent-evaluation'
$env:VASTFIX_EVAL_DATA = Join-Path $env:USERPROFILE 'Downloads/VastFix_CP3_Private_Evaluation/dataset.json'
$ai = Join-Path $env:TEMP 'vastfix-ai-cp3-c3e56e8'
# First setup, if missing:
# git worktree add --detach $ai c3e56e8e57e8e258b57f2e695099d51b706f2e66
# .venv/Scripts/python.exe -m pip install -r ai-service/requirements-dev.txt -r ai-service/requirements-embedding.txt
# .venv/Scripts/python.exe ai-service/prepare_model.py .venv/models/multilingual-e5-small
.venv/Scripts/python.exe -B "$pkg/workflow.py" validate
.venv/Scripts/python.exe -B "$pkg/workflow.py" prepare
.venv/Scripts/python.exe -B "$pkg/run_evaluation.py" --ai-source $ai --model-dir .venv/models/multilingual-e5-small
.venv/Scripts/python.exe -B "$pkg/workflow.py" check-artifacts
.venv/Scripts/python.exe -B "$pkg/workflow.py" check-artifacts --manifest "$pkg/results/checksums.json"
.venv/Scripts/python.exe -B "$pkg/run_regressions.py"
git diff --check
```

`run_regressions.py` copies sources into a temporary LF checkout matching `.gitattributes`; legacy rebuild tests cannot modify original CP1 bytes. Without private data it uses explicit in-memory software fixtures, never hidden test answers. Windows source trust is command-scoped; no global Git configuration is changed. Artifact hashes normalize CRLF/LF; raw submission hashes preserve exact bytes. Frozen repeated runs must reproduce metric/prediction bytes. Current evidence is in `results/validation.json`.

For a later actual review, `workflow.py verify-update` accepts the designated workbook fields or decisions keyed by stable IDs, actual reviewer, review date/time, a new version and a new external output path. It preserves source type, requires evidence for occurrence verification, and records revision history. Prepare the new package and regenerate affected results. Earlier metrics belong only to the earlier checksum.

The final private workbook is exported with `export_review.mjs --data PRIVATE_DATA --output NEW_ABSOLUTE_XLSX_PATH`, using the supported artifact-tool runtime supplied through `ARTIFACT_TOOL_NODE_MODULES`. Existing files and in-repository output paths are rejected. The original workbook is preserved.

The v7 export derives both ranking and presentation CSVs from measured JSON and the frozen configuration, rejecting stale IDs and numerical mismatches. V3 and v6 remain unchanged; the v6 CSV has a documented historical v3-ID defect. CP5 approved classification coverage 0/58 is reproduced through an actual HTTP service with startup/model loading, not treated as an integration failure. Re-imports are idempotent; completed observation decisions and existing pair labels cannot be replaced in place. See the report for new review-version commands and genuine-data dependencies.
