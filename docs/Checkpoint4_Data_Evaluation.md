# Checkpoint 4 — Data and independent evaluation

Owner/coordinator: **Công Thành**. Technical evaluation executed locally on 2026-12-11. New reference review, independent double annotation, verified physical observations and team QA acceptance remain pending.

## Requirements and completion

| Requirement | Implemented | Remaining evidence / acceptance |
|---|---|---|
| 4-CT1 | Corrected CP3 foundation; 25 clusters, 158 descriptions; schema, provenance and review workbook | 25 are scenarios, zero documented physical incidents; only A21/2H supported; new CP4 reference review pending |
| 4-CT2 | 45 reference relationships, lifecycle/recurrence/merge/reverse cases | 19 new relationships await human confirmation; backend CP4 projection acceptance |
| 4-CT3 | Two reviewers per building batch, independent raw inputs, pre-adjudication kappa, adjudication, leakage checks | 316 individual grouping decisions missing; no genuine independent raw submissions/adjudications |
| 4-CT4 | Frozen same-candidate historical snapshots; distinct effective Issues; single/max/centroid and ablations | Provisional adapter, not a deployed historical backend API |
| 4-CT5 | Actual E5, lexical/location baselines, language metrics, classifier and merge-rate measurement | Human precision/kappa and actual operational incorrect-merge rate unavailable |
| 4-CT6 | Code, tests, safe aggregates, checksums, private package/ZIP and six-sheet workbook | Team integration/QA and supervisor acceptance not claimed |

## Git foundation and dependency audit

- CP3 published and verified by fetch plus `git ls-remote`: `46bedea378d7004b5a3fa92131f956378a2db666`. Main remains `057ca4f3a57c1f2147f04ff31a89b4351b295c88`. CP4 starts directly from published CP3, without the local backup history.
- No CP3 correction commit: the two remaining defects were private-data metadata. A versioned corrected foundation is stored in the separate CP4 private package. Original CP3 data and both workbooks are unchanged. The CP4 commit carries stronger validation and documentation; no published commit is rewritten.
- `backup/cp3-before-push` contains earlier exposure, including full CP3 v1 answers. It is not an ancestor of CP4 and must not be pushed/merged. All CP3 data, including the former test, is now exposed dev. All 648 reachable text blobs were scanned for exact new holdout IDs/texts with zero matches; this does not prove semantic independence from existing incident types.
- Remote heads were unchanged at the audit. No newer CP4 branches or genuine new annotation/observation submissions were found. No team branch was merged or modified. No push.

| Member | Inspected branch / commit | Reused information and limits |
|---|---|---|
| Thành Lê | `codex/thanh-le-cp3-cp4` / `c3e56e8e57e8e258b57f2e695099d51b706f2e66` | Actual classifier, ranker, multisource schemas/max, centroid scorer, tuning grid, model verification, tests and runbooks. No newer compatible code found. Owner runtime metrics are not reported as local reproduction. |
| Chúc | `feat/cp3-feedback-notifications` / `bf16b75dc365c2ce1b80c567d7d467961a728b21` | Closed/reopen/overview behavior. CP4 cycle/timestamp meaning still requires confirmation. |
| Sơn | `feat/cp3-manager-overview` / `3a9d1eaeff1bc39719eb6106538421382774b63a` | Mock preview is UI context only, no verified incidents. |
| Hải Anh | `data/cp2-pilot-review` / `87a53e6e2f7152d368a6637278cb364ebea94f43`; integrated main contracts | A21/2H scenario context; Report/Issue and star merge/reverse contracts. No new approved CP4 taxonomy/catalog. |
| Dương | `feat/duong-reporter-frontend` / `e8c4048d602fe54ab2229fe2dda7470a105d2867` | Reporter preserves original text and optional category; no new physical contributions. |
| Hoàng Anh | `feat/hoang-anh-integration` / `cb01332c06b7d939c417c519c78628f5877f3b4b` | Integration history and QA handoff; no new independent labels found. |

Exact file paths and source hashes are in the existing [source registry](../evaluation/duplicate-detection/independent-evaluation/sources.json). Main `src/lib/duplicate-candidates.ts` still sends origin Reports of non-CLOSED, unmerged Issues. `src/lib/workflow/queries.ts` exposes active related Reports in detail. The AI `/v2/duplicates` contract is available; the shared backend multi-source proxy and historical authorized projection are not integrated.

## Data card, corrections and gaps

- CP3: 16 reviewed scenario clusters, 100 reports (96 linked + 4 ambiguous), 66 VI / 34 EN, 26 reviewed relationships. Twelve object details still incorrectly said floor 2 for two related lamp episodes. They now say floor 4 in the private foundation; the same asset and two distinct episodes remain unchanged. No other stale object-detail floors were found.
- Updated notice: completed manual CP3 plausibility/reference review by Công Thành, physical occurrence separate and unverified, independent annotations pending. Original report text, stable IDs, old category targets and the first 26 relationship records are preserved.
- CP4: **25 scenario clusters**, 150 linked + 8 identity-ambiguous reports = **158** (104 VI / 54 EN). Added 9 clusters / 58 reports / 19 pairs. Every cluster has four VI and two EN reports. No physical observations, witnesses, permissions or repair logs were fabricated.
- Categories: ELECTRICAL 7, PLUMBING 7, HVAC 5, CIVIL 6. These are the four supported provisional codes; new production categories were not invented.
- Buildings: A21 12, 2H 13. A21 floors 4/5/6/7/8: 2/3/3/1/2 learning clusters; floor 3 has one inherited non-learning restroom. 2H floors 3/4: 7/6. Sublocations/equipment are scenario metadata, not an approved facility inventory.
- The official [USTH campus page](https://usth.edu.vn/en/about-us/campus/) supports A21 and 2H building identifiers. It does not establish incident occurrence or a third detailed building catalog. The 3–5 building target remains a gap.
- Human reference review: 116 inherited cluster/report records accepted; 14 of these are tagged mechanical CP3 metadata corrections. 67 new cluster/report records pending. Pairs: 26 previously reviewed, 19 new pending. All 183 cluster/report occurrence statuses remain UNVERIFIED; observed/documented incident count **0**.
- The benchmark meets scenario size and bilingual coverage. It does not meet 20–25 actual incidents with evidence, 3–5 confirmed buildings, independent labeling or operational trial requirements.

## Review organization and privacy

| Blind building batch | Clusters / reports | Reviewer 1 | Reviewer 2 | Adjudicator |
|---|---:|---|---|---|
| A21 | 12 / 76 | Dương | Sơn | Hoàng Anh |
| 2H | 13 / 82 | Chúc | Hoàng Anh | Dương |

Assignments are proposed pending actual review. Authors and coordinator cannot independently annotate their own records. Reviewers must confirm NO_REFERENCE_ACCESS, submit their own named/timestamped CSV, and receive only the building packet and their own blank input. Never send the complete private dataset, mapping, ZIP or full workbook as a blind packet.
The frozen CP4 evaluator currently scores scenario references only; it explicitly rejects --annotation-report. After genuine submissions, validate/adjudicate them and create a new labelled evaluation version before reporting independent human precision. This integration remains pending, not silently substituted with scenario labels.

Kappa is calculated before adjudication within each fixed reviewer pair, on unordered stable-description pairs derived from local grouping decisions. Arbitrary group names are not compared. UNCERTAIN is a third class; missing decisions are excluded. Pair relations are dependent and small/constant samples are limited. Current shared decisions **0**, observed agreement/kappa **NOT_RUN**, adjudications **0**. Raw submissions, when received, are archived with exact byte hashes.

## Frozen protocol

- Seed 4012026 is recorded. All 16 exposed CP3 clusters / 100 descriptions are dev. The 9 new clusters / 58 descriptions form a preliminary scenario holdout. Shared equipment and recurrence episodes cannot cross dev/test. Holdout generation by the evaluator is disclosed; this is not an independent real-world holdout.
- The split and private query/candidate manifests are persisted before tuning. Dev-only leave-one-cluster-out selection uses the owner threshold/margin grid; final prototypes use at most 20 exposed dev reports per category. One inherited category-null light report is excluded from dev classification pending separate policy review, rather than teaching that missing location implies category abstention.
- Category identity and duplicate identity are separate. Four new incomplete-location reports have clear HVAC/PLUMBING construction targets but UNCERTAIN duplicate identity. Those new target decisions await human review. No old reviewed category target was silently relabeled.
- Freeze includes dataset/split/input/event hashes, AI source/model manifest/revision, adapter hashes, prototypes, aggregation selection, threshold/margin, weights, half-life, metrics and uncertainty policy. Implementation-only audit revisions after the first execution are recorded explicitly as `holdout_already_observed`; configurations, labels and candidate sets did not change.
- Each report is a simulated potential query at its original scenario timestamp, not a sequence of actual production submissions. Candidate sources come only from the same split and building, as of that time. Self/future, CLOSED effective Issues and language-protocol mismatches are excluded with IDs and reasons. Semantically matching but ineligible reports remain identified as excluded positives, never negatives.
- A live star merge hides the source Issue independently and maps its immutable Report to the effective target. Reverse removes exactly that mapping and restores the source Issue. No chain/cycle/duplicate source mapping is accepted. Target status controls eligibility. Reopen and unsuccessful repair stay in the same episode; a completed successful repair followed by a later failure is a new episode.
- This event replay is an explicit provisional evaluation projection, not a backend historical API or evidence of production events. Authorization is an assumed common campus evaluation scope; real role/visibility projection remains an integration dependency.
- All methods receive the same effective Issue candidate universe. Single-source uses the earliest eligible source; max uses the owner ranker; centroid uses the owner unique-text normalized centroid. Language results filter source reports, not issue IDs or labels, before applying the identical protocol.
- Query category is the same frozen E5 prediction for every method, never the gold query label. Candidate category and location/detail are scenario backend metadata. Exact equipment detail can make retrieval optimistic; the no-location/detail ablation quantifies that dependency. Missing floor/area use transport sentinels, not claimed campus IDs.
- Source text inputs, timestamps, language, episode, effective IDs, merge state, exclusions, positive references, dataset/config hashes are all preserved in the private manifest and detailed outputs. Positive labels are attached after model request construction and never passed to the scorer. No candidate trimming to boost scores.
- Recall@3/@5: per-query fraction of all eligible positive Issues, averaged over positive queries. MRR@5: first eligible positive in the first five, otherwise zero. Precision: known positive suggestions / known suggestions, top five at .35. UNCERTAIN excluded and denominator reported. No-candidate cases are unassessable. All effective Issue IDs in top five are unique.
- 58 queries, 45 positive queries, 108 query/positive-Issue incidences, 13 queries without eligible positives. Candidate Issue count per query: min 2, median 12.5, max 26. 34 queries contain a multi-source Issue. Dependent paraphrases do not supply 58 independent incidents.

## Actual runtime and results

Pinned AI commit `c3e56e8e57e8e258b57f2e695099d51b706f2e66`. E5 `Xenova/multilingual-e5-small`, revision `761b726dd34fb83930e26aab4e9ac3899aa1fa78`, ONNX quantized `multilingual-e5-small-q8-v1`; existing verified files reused, CPUExecutionProvider, two intra-op threads, 512 tokens, cache 2048. No duplicate model download. Actual local inference **RUN**. Consolidated [model manifest](../ai-service/model-manifest.json); exact runtime/dependencies and source hashes in aggregate metrics.
Owner full weights semantic/location/detail/category/recency = .60/.20/.10/.05/.05, half-life seven days; duplicate threshold .35 unchanged. Semantic-only, semantic+location and semantic+time keep the same semantic weight without redistributing disabled weights. Without-location also removes detail. Dev selected **single representative**; max and centroid are still separately reported.

All figures below are construction-reference metrics pending new human review. Human precision is N/A.

| Method | Positive queries | Recall@3 | Recall@5 | MRR@5 | Scenario precision .35 | No suggestions |
|---|---:|---:|---:|---:|---:|---:|
| location_only | 45 | 0.6148 | 0.8074 | 0.6489 | 0.4030 | 2 |
| location_category | 45 | 0.6148 | 0.8074 | 0.6489 | 0.4030 | 2 |
| tfidf | 45 | 0.4167 | 0.5370 | 0.6622 | 0.4400 | 18 |
| e5_single | 45 | 0.9500 | 1.0000 | 1.0000 | 0.4219 | 0 |
| e5_max | 45 | 0.9500 | 1.0000 | 1.0000 | 0.4219 | 0 |
| e5_centroid | 45 | 0.9500 | 1.0000 | 1.0000 | 0.4219 | 0 |
| semantic | 45 | 0.4222 | 0.6019 | 0.5548 | 0.2266 | 0 |
| semantic_location | 45 | 0.6093 | 0.7963 | 0.6433 | 0.3125 | 0 |
| semantic_time | 45 | 0.4333 | 0.6241 | 0.5789 | 0.2383 | 0 |
| without_location | 45 | 0.5537 | 0.7167 | 0.5915 | 0.2812 | 0 |
| without_time | 45 | 0.9500 | 1.0000 | 1.0000 | 0.4219 | 0 |

For E5 max: 108 true selected / 256 known selected = .421875; 20 uncertain suggestions excluded. No claim that perfect MRR or Recall@5 proves field performance. Multi-source max and centroid tie single-source on this holdout; there is no measured benefit here.

### E5 max by language

| Group | Queries / positive queries | Positive incidences | R@3 | R@5 | MRR@5 | Known selected / uncertain excluded | Precision |
|---|---:|---:|---:|---:|---:|---:|---:|
| VI-VI | 38 / 27 | 45 | 1.0000 | 1.0000 | 1.0000 | 166 / 10 | 0.2711 |
| EN-EN | 20 / 9 | 9 | 1.0000 | 1.0000 | 1.0000 | 75 / 10 | 0.1200 |
| VI-EN | 38 / 27 | 27 | 1.0000 | 1.0000 | 1.0000 | 121 / 10 | 0.2231 |
| EN-VI | 20 / 18 | 45 | 0.8750 | 1.0000 | 1.0000 | 84 / 10 | 0.5357 |

EN-EN has only nine positive queries/one earlier English positive each. Its 100% recall is a small scenario result, not inferred from cross-language retrieval. All baselines and ablation language values/sample counts are in `results/multisource/metrics.json` and the ranking CSV.

### Classification (58 construction targets; 38 VI / 20 EN)

| Method | T / margin | Accuracy | Macro-F1 | Coverage | Abstention | Accepted accuracy |
|---|---|---:|---:|---:|---:|---:|
| lexical | 0.35 / 0.02 | 0.9138 | 0.9505 | 0.9310 | 0.0690 | 0.9815 (54 accepted) |
| e5 | 0.85 / 0.02 | 0.6897 | 0.8066 | 0.7069 | 0.2931 | 0.9756 (41 accepted) |

| E5 category | Support | Precision | Recall | F1 |
|---|---:|---:|---:|---:|
| CIVIL | 18 | 1.0000 | 0.5000 | 0.6667 |
| ELECTRICAL | 12 | 0.9091 | 0.8333 | 0.8696 |
| HVAC | 14 | 1.0000 | 0.5714 | 0.7273 |
| PLUMBING | 14 | 1.0000 | 0.9286 | 0.9630 |

Confusion matrix rows true CIVIL/ELECTRICAL/HVAC/PLUMBING/out-of-scope and columns predicted CIVIL/ELECTRICAL/HVAC/PLUMBING/abstain:

```json
[[9, 0, 0, 0, 9], [0, 10, 0, 0, 2], [0, 1, 8, 0, 5], [0, 0, 0, 13, 1], [0, 0, 0, 0, 0]]
```

| Method/language | n | Accuracy | Macro-F1 | Coverage | Abstention |
|---|---:|---:|---:|---:|---:|
| lexical/vi | 38 | 0.9211 | 0.9626 | 0.9211 | 0.0789 |
| lexical/en | 20 | 0.9000 | 0.9226 | 0.9500 | 0.0500 |
| e5/vi | 38 | 0.5789 | 0.7141 | 0.6053 | 0.3947 |
| e5/en | 20 | 0.9000 | 0.9495 | 0.9000 | 0.1000 |

Lexical beats E5 on these repeated scenario incident types. E5 still abstains on 17/58 inputs, with CIVIL recall .50 and HVAC .5714. Confidence is not a calibrated probability. CP3 historical scores used a different dataset/protocol and are not an improvement baseline. On the SAME CP4 set/current prototypes, the old E5 .90/.02 thresholds give macro-F1 .5897 versus .8066 for dev-selected .85/.02; this isolates threshold policy only, not a new model architecture. The old lexical .95/.12 gives F1 0 versus .9505 at dev-selected .35/.02. No test-based retuning occurred.

### Source count, merge/reverse and errors

- Identical-text duplication was checked on all 58 query snapshots for owner max and unique-text centroid: rankings/scores invariant. Max over varied source texts can still have multiple-opportunity bias. Selected-source-count denominators are reported; this benchmark is too small to establish causal fairness or a multi-source improvement.
- Ten separately unscored actual-E5 probes check both sides of MERGE, REVERSE, CLOSE, REOPEN and UNSUCCESSFUL_REPAIR boundaries with a warmed scorer. No stale source-to-Issue mapping or duplicate top-five Issue was returned. These probes are not additional holdout samples.
- The scenario timeline contains 18 legitimate same-episode merge projections and nine reversals used to test eligibility, plus closed/reopen/unsuccessful-repair states. These are not application transaction logs. No actual manager-approved trial data or confirmed incorrect-merge reversals were provided.
- Actual incorrect-merge rate **N/A**. The implemented numerator is confirmed incorrect merges reversed / all trial merges. Ordinary reverse operations do not enter the numerator. A separate software fixture verifies one incorrect reversal among three merges gives 1/3; it is not human/operational evidence.
- Private error analysis contains exact report examples and ID-linked rankings for false suggestions, cross-language retrieval, similar equipment, recurrence, excluded closed positives, ambiguous identity and classification abstention. Shared reports contain only safe aggregate findings.
- Thành Lê: prioritize dev-selected suggestion threshold/calibration and HVAC/CIVIL VI prototypes, investigate semantic-only false suggestions and abstention. Preserve current test outcomes; use a new version or new data for later model selection.
- Hải Anh/Chúc: approve effective source projection, role visibility, confirmed category/location inputs, timestamp/cycle meaning and source restoration after reverse. Current exact equipment details strongly aid ranking and must exist in real inputs before deployment claims.
- Hoàng Anh: reproduce with the pinned model, verify application merge/reverse transactions separately, and arrange blind review before granting reference access. Collect new real-world holdout incidents after this scenario round.

## Storage and reproduction

Code remains in `evaluation/duplicate-detection/independent-evaluation/`; no checkpoint4 directory and no obsolete CP1/CP2 artifacts restored. CP3 aggregate outputs remain historical under `results/`; current CP4 safe aggregates are under `results/multisource/`. Full labels, splits, event/query manifests, mapping, blind templates, detailed predictions/errors, corrected foundation and checksums are outside Git in the private package.
Shared dev exports now contain 99 exposed CP3 classifier rows and prototypes only. Do not give the full package or workbook to Thành Lê. For CP3 historical reproduction, use a separate checkout of published `46bedea` and a COPY of the original CP3 package; do not run exporters over the preserved originals.

```powershell
$env:PYTHONUTF8='1'
$pkg='evaluation/duplicate-detection/independent-evaluation'
$env:VASTFIX_EVAL_DATA=Join-Path $env:USERPROFILE 'Downloads/VastFix_CP4_Private_Evaluation/dataset.json'
$ai=Join-Path $env:TEMP 'vastfix-ai-cp3-c3e56e8'
$env:VASTFIX_AI_SOURCE=$ai
.venv/Scripts/python.exe -B "$pkg/workflow.py" validate
.venv/Scripts/python.exe -B "$pkg/workflow.py" check-artifacts
.venv/Scripts/python.exe -B "$pkg/run_evaluation.py" --ai-source $ai --model-dir .venv/models/multilingual-e5-small
.venv/Scripts/python.exe -B "$pkg/run_regressions.py"
Push-Location "$ai/ai-service"
& 'C:/Users/Admin/Documents/VastFix/.venv/Scripts/python.exe' -B -m pytest -q -p no:cacheprovider tests
Pop-Location
git diff --check
```

The private `reproduce.ps1` accepts explicit repository, pinned AI checkout and model directory paths and compares regenerated metric/prediction bytes against the sealed package. To revalidate after authorized new human decisions, create a new dataset/version/output round; do not override the freeze. `workflow.py seal` updates manifests only after validation. Raw human files retain exact byte hashes.

New workbook keeps the same six worksheets, dynamic counts, editable decisions/dropdowns, filters and frozen headers. CP3 decisions are preserved, new decisions/reviewer/date are blank. Verification_Summary is the authoritative intake sheet; detailed tabs support review. Saved XLSX rows are compared to every dataset record and all pairs, rendered across all six sheets and checked for formulas, styles and XML order. Native desktop Excel opening is not claimed.

Private package includes full data/schema/sources, corrected foundation, reference pairs in the dataset, private split/snapshots, reviewer templates and raw storage, model/configuration hashes, predictions/errors, reproducibility instructions and checksum manifest. ZIP is opened and all entries compared to the package; the full reference workbook stays separate.

## Verification and publication

- Regression commands above: **108 evaluation tests**, **18 main AI tests**, **31 pinned owner AI tests**; verify final recorded counts in `results/multisource/validation.json`. The owner interface test runs in a clean subprocess so legacy `app` imports cannot shadow the pinned source. A reproduced Windows temp ACL denial was resolved with separate unique test/code temporary roots, without changing filesystem permissions.
- Actual E5 run repeated with frozen config; exact output byte comparison is recorded in validation. Dataset/model/source checksums, original CP3 artifacts, current private-data exclusion and all reachable prior text history are checked.
- No additional CP3 correction branch/commit needs publication. The external corrected foundation is private and must not be pushed.
- After reviewing the local CP4 commit and fresh remote safety checks, publish ONLY the feature branch manually:

```powershell
git switch feat/cp4-final-evaluation
git fetch origin
git log --oneline origin/main..HEAD
git push --dry-run --set-upstream origin HEAD:refs/heads/feat/cp4-final-evaluation
git push --set-upstream origin HEAD:refs/heads/feat/cp4-final-evaluation
```

No automatic push, merge into main, force push, rebase, reset, amend or new history rewrite was performed. Team QA and supervisor acceptance are separate from technical implementation.
