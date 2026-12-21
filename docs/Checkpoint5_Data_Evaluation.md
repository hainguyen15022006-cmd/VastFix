# Checkpoint 5 — Data and independent evaluation

Owner: **Đinh Công Thành**. Evaluation date: **21 December 2026**.
Experiment: `cp5-config-audit-v7`. This is a reproducible configuration audit on previously exposed scenarios. Physical observations, independent annotations and operational manager trials remain incomplete.

## Scope and status

| Task | Technical implementation | Available data | External dependency |
|---|---|---|---|
| 5-CT1 | DONE: stable IDs, validation, raw archives, immutable decisions and idempotent intake | 25 pending observation assignments | Original forms and actual reviewer feedback |
| 5-CT2 | DONE: dataset/version/checksum, provenance, location/equipment/evidence checks | 25 scenario clusters; 2 buildings; zero physical verification | Verified incidents/evidence in 3–5 buildings and permissions |
| 5-CT3 | DONE: blind packets, eligibility, raw labels, pre-adjudication kappa, third reviewer | 0/45 valid paired labels; 90 individual decisions missing | Eligible independent reviewers and actual decisions |
| 5-CT4 | DONE: actual E5/HTTP crosscheck, baselines, diagnostics, aligned snapshots, language/error metrics | Exposed scenario audit complete; human precision and false-merge rate N/A | Unseen holdout, human reference labels and eligible manager trials |
| 5-CT5 | DONE: report, editable slides/charts, script and handoffs | Three corrected external deliverables | Group rehearsal and academic acceptance |

Technical submission readiness does not establish physical evidence or full academic acceptance. The team-approved AI configuration is retained; there is no outstanding configuration approval request.

## Repository and dependency audit

Base: `7041c997fb3e7d0e3171e6234460f502d5f71aaf` (`origin/main`), already containing published CP3 `46bedea` and CP4 `ada57a3`. The integration includes `71c4848` and regression-runner fix `9d4abf5`. Work continues on `feat/cp5-final-evaluation`; no teammate branch was merged, checked out for modification or rewritten. The feature branch has no upstream. No commit, push or PR is part of this work.

| Inspected remote branch | Commit | Relevant evidence |
|---|---|---|
| `main` | `7041c99` | Integrated evaluation, multi-source backend, active catalog and lifecycle contracts |
| `feat/cp4-final-evaluation` | `ada57a3` | Historical schemas, private data, review exporter, metrics and frozen CP4 protocol |
| `feat/thanh-le-cp5-ai` | `6416f67a52f5d02389f7c7dc3e31e2a52e39b63f` | `docs/Thanh_Le_CP5_Model_Card.md`, `compose.cp5-ai.yaml`, `ai-service/benchmark_cp5.py`, `scripts/check-cp5-ai.mjs`, model manifest and actual scorer |
| `feat/cp5-manager-finalization` | `c49cc89521cf3de5e34e5c31b6785553a0f811c5` | SO1 and SO4/SO5 handoffs, comparison/merge/reverse/conflict browser scripts and recorded fixture results |
| `test/cp4-system-readiness` | `de90d0d8e7375ee191027b20580e4353273645aa` | `docs/cp4/CP4_Test_Report.md`: QA on the older CP2 application base, not CP5 ranking quality |
| `test/cp3-integration` | `7a71dd8191db5db0f6439a9f0cd0a75abeeb5985` | Integrated build `158e5da`, data status PARTIAL and real contributions still pending |
| `feat/cp34-sla-manager-integration` | `b3d5e041a15b0cc9638c9d9f5337a7dbd3f8e044` | Closed/reopen/recurrence/SLA integration |
| `feat/cp4-platform-catalog-map` | `f544795382249580d3d946bb94ad9ed07b5603ea` | `docs/Checkpoint4_Platform_Contract.md`, catalog seed and candidate projection |
| `feat/duong-cp3-cp4` | `7f9173ea9cc9745093aa4dfa5567190221ae3469` | Integrated reporter/staff flows and original report preservation |
| `feat/cp3-feedback-notifications` | `5017f437f495cdaae38e96729559addbf8aa7178` | Feedback, reopen and statistics contracts |

`feat/cp34-evaluation-integration` is no longer a remote head; its evaluation integration remains in main. Fetch/prune succeeded. CP5 AI changes add operating/benchmark material; the relevant AI core and manifest match the integrated source. Owner-reported latency and browser results are contextual evidence, not locally reproduced quality metrics.

Sơn's `docs/evidence/cp5-son-demo-2026-12-20/results.json` and manager scripts record disposable PostgreSQL fixtures, synthetic images, preserved Report IDs and successful merge/reverse behavior. They do not provide an eligible human decision sample with independently established expected relationships and recorded reasons for false-merge measurement.

## Dataset card and preservation

Dataset remains **`vastfix-cp4-scenario-reference-v1`**, canonical SHA-256 **`2ba044874f1e02ce9a6b8be63de13b8119de1d8c6abc077bec484ccf705870f9`**. CP5 does not relabel or expand this dataset.

| Inventory | Actual count / status |
|---|---|
| Incident clusters | 25, all SCENARIO |
| Descriptions | 158: 150 cluster-linked, 8 ambiguous |
| Languages | 104 Vietnamese, 54 English |
| Buildings | A21: 12 clusters; 2H: 13 |
| Reference pairs | 45, including duplicate, non-duplicate and uncertain relationships |
| Preserved cluster/description reference reviews | 116 CP3 records, including 14 mechanically corrected metadata records |
| Pending new reference reviews | 67 cluster/description records and 19 new pairs |
| Physically verified clusters | **0** |
| Actual incident photographs / verified usage permissions | **0 / 0** supplied |
| Valid independent paired annotations | **0/45**, 90 individual pair decisions missing |
| Eligible manager trial transactions | **0**, false-merge rate N/A |

Scenario plausibility review by Công Thành on 11 December is preserved. It does not establish physical occurrence or independent double annotation. Equipment IDs, sublocations, event times and repair/recurrence timelines are scenario metadata. Supporting physical evidence, incident timestamp verification and room/equipment inventories are missing.

The current demo seed (`database-starter/prisma/seed-cp4-demo.ts`) explicitly marks A21/2H floors and HALL/OTHER areas as illustrative. It does not verify real rooms, equipment or GPS. Observation collection tracks A21 academic floors 4–8, 2H, A10 floor 8 and A30 floor 1. A10/A30 have no supplied original forms or verified catalog records here. The user explicitly relayed the project leader's acceptance of the inherited A21 floor-3 restroom scenario. This confirmation is retained in its original scope. The floor 4–8 rule applies only to A21 academic learning areas. The incident is preserved without relocation or a floor-range error; it is not counted as independently observed. The 20–25 incident-cluster count target is met by 25 scenarios. The 3–5-building target is unmet with two buildings. Physical verification is a separate evidence requirement and remains zero.

Original CP3/CP4 packages and workbooks remain outside Git and unchanged. The CP5 private package retains every CP4 input/result file under `benchmark/` with preservation hashes. Original CP3 data is not edited. Public historical results under `results/` and `results/multisource/` are unchanged. CP5 v1/v2 diagnostics remain private. The previous v3 aggregates and all three delivered exports remain unchanged. V4 diagnostic and V6 final runs add review validation and context provenance; V6 also distinguishes the achieved scenario-count target from missing physical evidence. All retrieval/classification outcomes and candidate snapshots exactly match v3. V4 remains private as an intermediate diagnostic.

## Observation consolidation and review

| Reviewer assignment | Observation IDs |
|---|---|
| Chúc | VF-OBS-001–004 |
| Dương | VF-OBS-005–008 |
| Sơn | VF-OBS-009–012 |
| Thành Lê | VF-OBS-013–016 |
| Công Thành | **VF-OBS-017–019** |
| Hoàng Anh | VF-OBS-020–022 |
| Hải Anh | VF-OBS-023–025 |

A fresh fetch and search of all 26 available remote tips found only two VF-OBS mentions (Sơn's prior wording review and Thành Lê's pending intake), not original forms. Original form content was not found in relevant reachable project history, inspected branches, CP3/CP4 external packages or known exports. Sơn mentions an earlier wording review of 009–012, but supplies no corresponding original forms or per-form decisions. This mention is preserved as context; it is not converted to completed review rows.

All 25 observation rows therefore begin PENDING, with original wording, corrections, actual reviewer, dates, evidence and firsthand confirmation blank. No mapping to CP4 clusters is inferred. An explicit mapping needs a valid cluster ID and supporting evidence.

`final_review.py` validates OK / NEEDS_CORRECTION / UNCERTAIN / PENDING, assignments, named dated decisions, reasons, required correction values and area-specific location scope. The optional `area_kind` field distinguishes ACADEMIC, RESTROOM, CORRIDOR, TECHNICAL, OTHER and UNKNOWN. A21 nonacademic floors are preserved; an unknown area kind produces a clarification warning rather than a false floor error. Workbook imports preserve original content, archive exact submitted bytes and write digest-addressed decision revisions. Firsthand confirmation additionally needs a named dated witness, actual incident time, equipment, location and evidence. Human review and physical witnessing remain distinct.

The external workbook combines instructions/summary/progress in `Overview`, dataset evidence in `Verification_Summary`, and working tabs for observations, clusters, descriptions, pairs, sources, coverage, changes, missing inputs and manager trials. `Change_Log` links to observation inputs to avoid conflicting decisions. No new human decision is prefilled.

## Technical validation and confirmed project context

The latest user-supplied material reports a completed technical review of the nine additional CP4 clusters, 58 descriptions and 19 reference cases, including VI/EN semantics, equipment, locations and failure episodes. It is recorded as **USER_REPORTED_TECHNICAL_VALIDATION**, with the supplied material's content hash and exact scope inside the private package. No actual reviewer identity, signature, review date, independent label or physical confirmation is inferred. Existing 116 inherited decisions remain unchanged; the 67 new cluster/description records and 19 pair decision cells remain blank pending explicit human review records.

Automated validation passes for all 25 clusters, 158 descriptions (150 linked / 8 ambiguous) and 45 reference cases: 26 DUPLICATE, 11 NON_DUPLICATE, 8 UNCERTAIN. The 19 newly specified expectations match the existing construction labels exactly. The same-lamp repair/recurrence episode boundary is preserved. No explicit reference IDs or DUPLICATE/NON_DUPLICATE/UNCERTAIN tokens occur in model text. Descriptions often make equipment or episode distinctions explicit; this controlled wording can make the benchmark easier than natural reports. Historical text is preserved and this limitation remains visible.

Confirmation categories remain separate: accepted project/scenario context; automated technical consistency; user-reported semantic technical review; named human plausibility decisions; independent paired annotations; and physically witnessed incidents. The last two categories have zero eligible records here. A10 floor 8 and A30 floor 1 remain accepted collection targets, with no supplied incident form or physical evidence. No optional scenario expansion was needed to repair a genuine coverage defect; creating extra scenarios would not establish independent evidence.

## Independent annotation

The existing CP4 building-group workflow is preserved. CP5 also supports explicit labels on 45 blinded comparison pairs, with separate A/B workbooks and CSV intake. These are alternative annotation units; the old 316 grouping decisions and the new 90 pair decisions must not be summed as independent samples.

Individual author identities are not established by the generic `SCENARIO_CONSTRUCTION` tag. Công Thành is excluded as coordinator/reference author. Other reviewers' prior reference access is UNKNOWN, not assumed absent. Before a reviewer receives a packet, confirm actual authorship history, record `authorship_checked=true`, `reference_access=NO` and a timezone-aware prior attestation; exclude already seen pairs. Templates do not certify eligibility.

Only the separate reviewer packet may be distributed after eligibility checks. The full coordinator ZIP, private mapping, dataset, reference pairs and review workbook contain answers and must not accompany blind packets. Reviewer workbooks contain no reference labels, reference cluster IDs, another person's decisions or hidden answer sheets.

Raw submissions are archived by exact byte hash. UNCERTAIN is a third nominal label. Missing labels are excluded and counted, never converted to NON_DUPLICATE. Agreement, a three-class matrix and Cohen's kappa are calculated **before** adjudication. No overlap gives N/A; a constant-label expected agreement of one gives undefined kappa, also N/A. Third-reviewer adjudication requires an actual disagreement, reason, identity and timestamp; raw labels remain intact and inconsistent duplicate equivalence is rejected.

Current status: **0 valid paired annotations, 45 missing valid pairs, agreement and kappa N/A**. A genuinely labelled benchmark requires a new frozen labelled version; this scenario audit does not silently replace missing human relationships with construction labels.

## Frozen benchmark protocol

- All 16 exposed CP3 clusters/100 reports remain dev. The 9 CP4 clusters/58 reports remain a fixed evaluation partition, already observed during CP4. No CP5 threshold, prototype, split or label selection uses this partition. There is **no new unseen CP5 holdout**.
- The primary CP5 replay requires building/floor/area metadata. Four incomplete queries and incomplete candidate sources are explicitly excluded before source/Issue caps. It has 54 queries, 45 positive queries, 108 query-positive-Issue incidences and 636 query-candidate-Issue incidences. Nine queries have no eligible positive.
- The compatibility replay retains the earlier 58 queries and transport sentinels. It exposes 20 threshold-selected UNCERTAIN suggestions, excluded from precision. Both protocols are retained; structural exclusions are not used to hide the uncertain cases or change known labels. Precision and ranking results are unchanged between these two protocols.
- Eligible sources are same-split, same-building, already submitted, non-self and under a non-CLOSED effective Issue at the simulated snapshot time. Reopen/repair/merge/reverse use the preserved scenario event timeline. Reports are immutable; active star merges map them to effective Issues; reverse removes the corresponding edge. Related reports count once per effective Issue.
- Caps follow the inspected backend: region order area/floor/building; Issue createdAt descending with ID ties; origin source first, then active incoming merges; at most 50 Issues, 4 sources per Issue, 200 sources total, 5 returned Issues. Full exclusions and IDs remain private.
- The replay assumes common campus authorization and synthetic origin-Issue creation time. Required location structure is checked; live catalog membership, actual role visibility, database historical replay and post-inference graph races are **not** reproduced by this offline adapter.
- Query category is absent, matching the optional user-category case. It is neither a gold label nor a classifier prediction. Candidate categories and exact equipment details remain construction metadata. This differs from CP4's predicted-query-category control and is disclosed rather than presented as an architecture improvement.
- Location-only is the inherited **`0.8 × location_similarity`**. Location-plus-category adds **`0.2 × category equality`**. Category equality is zero when the query category is absent, so these controls tie here. TF-IDF reuses the CP2 implementation and takes the maximum source score per effective Issue.
- E5 uses the actual owner ranker: semantic/location/detail/category/recency weights `.60/.20/.10/.05/.05`, seven-day recency half-life, maximum source score per effective Issue, threshold `.35`. Scores/confidence are not calibrated probabilities.
- All comparable methods receive identical query/candidate snapshots. Assertions compare query IDs, candidate Issue IDs and snapshot hashes. VI–VI, EN–EN, VI–EN and EN–VI filter sources by language before scoring. Combined cross-language metrics recompute the union of directional query protocols.

Recall@k is mean per-query retrieved-positive fraction over all eligible positive Issues, on positive queries only and before threshold. MRR@5 uses the first positive rank, or zero if absent. Precision is known positive / known threshold-selected top-five suggestions; UNCERTAIN is excluded with its count. False positives are known non-duplicates selected; false negatives are eligible positives missing from thresholded suggestions. Numerator sums and denominators are stored in JSON. No-positive queries remain in suggestion/precision counts.

## Actual model and measured results

Pinned AI: `6416f67a52f5d02389f7c7dc3e31e2a52e39b63f`. Model: `Xenova/multilingual-e5-small`, revision `761b726dd34fb83930e26aab4e9ac3899aa1fa78`, runtime `multilingual-e5-small-q8-v1`. Verified existing tokenizer/quantized ONNX files were reused. CPUExecutionProvider, 2 intra-op threads, 512 tokens, cache 2048. No mock vectors or owner-reported quality values are substituted.

Actual `/v2/duplicates` code is crosschecked on 54 requests and `/classify` on 58 through in-process TestClient with the verified E5 scorer and explicit configuration. This verifies endpoint/schema/ranking behavior. The separate v7 HTTP check also exercises actual service startup/readiness and model loading. Network latency, deployed Compose behavior and target-machine timings remain **NOT MEASURED**.

### Retrieval, 54 queries / 45 positive queries / 108 positive incidences

| Method | R@3 | R@5 | MRR@5 | Precision at .35 | Returned known | FP | FN at threshold |
|---|---:|---:|---:|---:|---:|---:|---:|
| Location-only | .6148 | .8074 | .6489 | 81/201 = .4030 | 201 | 120 | 27 |
| Location + category | .6148 | .8074 | .6489 | 81/201 = .4030 | 201 | 120 | 27 |
| TF-IDF | .4167 | .5370 | .6622 | 22/50 = .4400 | 50 | 28 | 86 |
| E5 max | **.9500** | **1.0000** | **1.0000** | **108/256 = .4219** | 256 | 148 | 0 |

E5 returns suggestions for all 54 primary queries, including the nine without a relevant candidate. The full 58-query compatibility run returns 276 suggestions: 256 known plus 20 UNCERTAIN; its known precision is also 108/256. Perfect MRR means the first positive is ranked first; it does not imply that all five suggestions are correct.

### E5 max language results, primary protocol

| Query–candidate | Queries / positive queries | Positive incidences | R@3 | R@5 | MRR@5 | Precision | No suggestions |
|---|---:|---:|---:|---:|---:|---:|---:|
| VI–VI | 36 / 27 | 45 | 1 | 1 | 1 | 45/166 = .2711 | 0 |
| EN–EN | 18 / 9 | 9 | 1 | 1 | 1 | 9/75 = .1200 | 0 |
| VI–EN | 36 / 27 | 27 | 1 | 1 | 1 | 27/121 = .2231 | 8 |
| EN–VI | 18 / 18 | 45 | .8750 | 1 | 1 | 45/84 = .5357 | 0 |
| Combined cross-language | 54 / 45 | 72 | .9500 | 1 | 1 | 72/205 = .3512 | 8 |

All strata are unverified scenario construction references pending new human review. Independently labelled and physically verified strata each contain zero queries; their metrics are N/A. Paraphrases and directional protocols are dependent; no confidence interval or population generalization is asserted.

### Classification, same 58 targets (38 VI / 20 EN)

| Fixed profile | Threshold / margin | Macro-F1 | Coverage | Abstain |
|---|---|---:|---:|---:|
| Frozen CP4 categories + dev prototypes | .85 / .02 | .8066 | 41/58 | 17/58 |
| CP4 bank, CP5 margin | .85 / .08 | .0000 | 0/58 | 58/58 |
| Seed category names, CP4 margin | .85 / .02 | .2290 | 10/58 | 48/58 |
| Proposed CP5 seed names/runtime | .85 / .08 | **.0000** | **0/58** | **58/58** |

The actual deployed active catalog was not supplied; the CP5 names profile uses the four inspected seed names, not an invented live inventory. The frozen CP4 confusion matrix is reproduced exactly. CP5 best scores range .7983–.8701; the largest top-two margin is .04184, below .08, so all inputs abstain. No holdout-based correction is made to improve the result.

Known-class abstention counts as a false negative. Four-class macro-F1 includes all supported classes; undefined per-class precision uses zero. CP5 CIVIL/ELECTRICAL/HVAC/PLUMBING supports are 18/12/14/14, with F1 zero for each. Its confusion matrix sends all support to ABSTAIN. Coverage and F1 are zero in both language groups; accepted-prediction accuracy is N/A. Full per-class/language tables and matrices are in aggregate JSON.

## Errors, limits and operational rates

The exact equipment/location fields strongly aid retrieval; repeated scenario incident types and previously seen reports limit generalization. High Recall@5 coexists with 148 false suggestions. VI–EN has eight no-suggestion queries with no available English positive at that simulated time. EN–EN has only nine positive queries. Detailed IDs/texts/rankings and classifier margin errors stay in the private package.

Measured human precision and agreement are N/A. Manager false-merge rate is also N/A: zero eligible human trials. The implemented CP5 definition is MERGE decisions with an established NON_DUPLICATE expected relationship / MERGE decisions with a known expected relationship. UNCERTAIN expected outcomes are excluded. Actual identity, time, source/target, reasons and evidence are required. This is distinct from the historical CP4 rate of confirmed incorrect merges that were reversed; a reverse alone proves neither rate.

## Reproduction and private delivery

Source stays in `evaluation/duplicate-detection/independent-evaluation/`. Only source, tests, permitted dev material and aggregate results are public. The three updated deliverables are generated directly outside all Git worktrees. The final delivery folder contains exactly one XLSX and two ZIPs. Intermediate data, previews, dependency recovery and drafts stay in a separate external Temp workspace; the previous delivery folder is untouched. The coordinator ZIP contains confidential answers; individual blind packets are isolated within it and are the only material eligible for reviewer distribution after clearance.

```powershell
$env:PYTHONUTF8 = '1'
$pkg = 'evaluation/duplicate-detection/independent-evaluation'
$private = 'AUTHORIZED_EXTERNAL_EXTRACTION_DIRECTORY'
$ai = Join-Path $env:TEMP 'vastfix-ai-cp5-6416f67'
# Initial AI setup only if absent:
# git worktree add --detach $ai 6416f67a52f5d02389f7c7dc3e31e2a52e39b63f
# .venv/Scripts/python.exe -m pip install -r ai-service/requirements-dev.txt -r ai-service/requirements-embedding.txt
# .venv/Scripts/python.exe ai-service/prepare_model.py .venv/models/multilingual-e5-small
.venv/Scripts/python.exe -B "$pkg/final_benchmark.py" --package $private --ai-source $ai --model-dir .venv/models/multilingual-e5-small
# The private package also supplies reproduce.ps1 with checksum/repeat gates.
$env:VASTFIX_AI_SOURCE = Join-Path $env:TEMP 'vastfix-ai-cp3-c3e56e8-cp5-validation'
.venv/Scripts/python.exe -B "$pkg/run_regressions.py"
git diff --check
```

The regression environment uses a clean detached CP3 AI checkout at `c3e56e8`; a previous Temp checkout had missing files and was preserved while a new checkout was created. No reset or repair of that old tree was performed. Legacy in-place CP1 rebuild tests run only in isolated Temp copies.

For a **new** private package, use `final_review.py --package NEW_EXTERNAL_PATH --benchmark-source INTACT_CP4_PACKAGE`. Existing destinations are rejected. Export the full workbook with `export_review.mjs --final-package PRIVATE_PACKAGE --output NEW_EXTERNAL_XLSX`, using the supported Artifact Tool runtime. Existing output workbooks are rejected. Observation import uses `final_review.py --package PRIVATE_PACKAGE --review-workbook SAVED_XLSX`. Manager trial intake uses `--manager-workbook SAVED_XLSX`: blank rows are ignored, incomplete/synthetic submissions are rejected, actual values must be explicit (no formulas), raw XLSX bytes are archived, and prior trials cannot be overwritten. Reversal records require chronological merge/reverse timestamps and reasons. Use a new review version when adding genuine data. `export_review.mjs --refine-review EXISTING_XLSX --final-package PRIVATE_PACKAGE --output NEW_EXTERNAL_XLSX` preserves original decisions while updating technical context and area-kind input.

Blind XLSX intake uses `export_review.mjs --labels-to-csv REVIEWER_XLSX --output NEW_EXTERNAL_CSV`, preserving the original workbook by hash. Consolidate genuine inputs with `final_review.py --package PRIVATE_PACKAGE --left A.csv --right B.csv --reviewer-1 ACTUAL_NAME --reviewer-2 ACTUAL_NAME --exposure VERIFIED_EXPOSURE_JSON`; optional `--adjudication` accepts genuine third-reviewer decisions. New labels/reviews need a new labelled experiment version before research metrics are claimed.

Optional figures use `plot_results.py --metrics RESULTS_JSON --output NEW_EXTERNAL_FIGURE_DIRECTORY` with matplotlib 3.11.2. Saved charts are 300 dpi PNG and vector SVG. Historical CP4 reproduction must use its pinned historical code/manifest, not replace that manifest with CP5 source hashes.

Verification evidence is recorded in `results/cp5-config-audit-v7/validation.json`: evaluation/AI regressions, actual model/route checks, repeatability, original artifact preservation, workbook/slide checks, archive integrity, privacy scan and Git diff checks. Desktop Excel and PowerPoint are unavailable; successful OOXML/reader/Artifact Tool checks are not described as native Office opening.

## Presentation, individual contribution and handoff

Slides 6 and 7 follow Thành Lê's slide 5 model explanation. The private presentation ZIP supplies two editable slides, native chart data, 300 dpi figures, exact tables, a Vietnamese script targeting 90 seconds at 11:30–13:00, metric explanations and lecturer questions. Timing is a rehearsal target, not a measured recording. Content emphasizes construction-reference limits and the classification abstention result.

Đinh Công Thành's contribution: data/reference integrity and preservation, independent review intake, evidence and location gap reporting, fixed-snapshot benchmarking, actual model integration/crosschecks, denominator/error analysis, regression/privacy verification and final presentation preparation. This does not claim authorship of teammates' application or AI implementations.

| Recipient | Prepared handoff | Still needed |
|---|---|---|
| Thành Lê | Public dev data/prototypes and aggregate findings; CP5 margin/name-profile abstention diagnostics | Approved configuration retained; new unseen independently labelled data is needed before claiming field performance |
| Hoàng Anh | Pinned commits, manifests, commands and verification evidence | Target-machine reproduction, real trial records and author/access eligibility checks |
| Hải Anh | Actual denominators, dataset/evidence inventory and permitted deliverable boundaries | Original VF-OBS forms, verified campus catalog, taxonomy and release approval |
| Sơn | Two editable slides, chart/table sources, script and questions | Group slide integration/rehearsal and genuine manager trial decisions |

No teammate messages or external publication are performed. Công Thành should review `Observation_Review` first, supply the original 017–019 forms, consolidate other assigned forms, then review CP4_PENDING records and pairs. All new witness/identity/date decisions must come from actual contributors.

## Remote refresh

A second successful fetch/prune compared all 26 remote tips with the prior audit: no commits changed, no new branch appeared, and no new forms or genuine manager trials became available. Direct remote lookup confirms the feature branch does not yet exist on GitHub.

## Final source review and staging scope

CP5 source changes are confined to the existing evaluation package, its tests, two navigation READMEs, this report and aggregate results. The review includes all modified/new files. Python regressions, Node syntax, private intake, artifact checks and output-path rejection are validated separately from application type checking. The source commit remains null until the user chooses to commit; manifests identify normalized source hashes and the Git base.

No application/UI/database implementation, historical CP1/CP2 data, CP3/CP4 results or prior exported artifact is changed. No commit, push or PR is performed. The exact staging list is provided in the final response; private XLSX/ZIPs, answer keys, raw labels, weights and Temp material must remain excluded.

### Final validation results

The complete isolated evaluation regression has **168 passed, zero failed, zero skipped**; integrated AI tests have **31 passed, zero failed, zero skipped**. Node syntax validation passes. The root application typecheck initially could not run because `node_modules` was absent (PowerShell also requires `npm.cmd` under the existing execution policy). Dependencies were restored with the existing lockfile in an isolated external source copy; `npm.cmd run typecheck` then passed Prisma generation, Next route generation and TypeScript without changes to the application or a database connection. No whole-app build, UI demonstration or deployed-stack latency result is asserted.

The updated workbook preserves every original cell value/formula except nine authorized context/guidance/progress cells, retains all existing review decisions and native source hyperlinks, and adds the optional area-kind input plus technical-review summary. Both editable slides retain their original geometry, tables, native chart and byte-identical original embedded chart source workbook. Desktop Office remains unavailable. Archive CRC/extraction/checksum, privacy and final Git gates are recorded in the final aggregate validation JSON.

Workbook progress counts only non-PENDING decisions with original content, reason, actual reviewer and review time (plus a correction for NEEDS_CORRECTION). Missing-field counts remain visible. These counts do not certify valid identity/timezone/evidence: the importer performs those checks. Changing an unsubstantiated status to OK leaves the required-field completion count at zero; filling the required fields changes it to one, and restoring the blanks returns it to zero without changing the 158-description count. No test decision is saved.

Final sealed-package reproduction initially exposed nondeterministic agreement-label ordering from a Python set. V6 fixes the class/matrix order and tests serialization under three hash seeds. This changes no retrieval/classification result, label or candidate. V4/V5 remain intermediate private diagnostics; V3 and all previous deliverables are preserved.

## Finalized v7 correction and classifier diagnosis

The old external packaging helper loaded v3 metrics and hardcoded the v3 ID when writing CSV. Later export reuse copied that CSV into v6 and the presentation package. JSON measurement and frozen configuration were correct. `final_benchmark.py` now owns a single CSV serializer, deriving IDs and all 28 rows directly from measured JSON and the frozen configuration. A strict validator checks experiment/configuration/dataset identity, row membership and numeric values. Presentation tables reuse that validated serialization. Regression tests reject historical IDs, missing/extra rows, changed numbers and configuration/hash mismatches.

V7 is the sole corrected experiment revision. V3 and v6 remain byte-for-byte unchanged, including the documented v6 CSV defect. All candidate snapshots, classification predictions, retrieval scores and approved settings reproduce v6. The new revision adds serialization checks, gate diagnostics and import-history protection. Current v7 tables, metrics, frozen metadata, error analysis, validation and checksum manifests consistently identify v7. Historical references are intentional and retain their original identity.

The approved classifier uses both Vietnamese and English seed category names, max similarity per category, no extra prototype bank, threshold .85 and top-two margin .08. The actual owner code verifies the model/tokenizer hashes, truncates to 512 tokens, uses `query: ` and `passage: ` prefixes, attention-mask mean pooling, L2 normalization and clipped cosine similarity. Catalog codes and target mappings agree; abstentions count as false negatives across all four classes. Invalid inputs or inference failures abort evaluation rather than becoming abstentions.

For 58 valid inputs: **14 margin-only rejections, 44 rejections by both gates, 0 threshold-only, 0 accepted, 0 invalid inputs and 0 implementation errors**. Top-one similarity min/max/mean: **.798283/.870117/.836384**. Margin min/p25/median/p75/p95/max: **.000510/.003622/.007609/.015958/.034005/.041834**, mean **.011180**. All margins are below .08. CP5 Macro-F1=0 and coverage=0/58 are genuine behavior on this exposed scenario set. Frozen CP4 still reproduces Macro-F1=.8066 and coverage=41/58. No threshold, prototype or holdout tuning occurred.

An isolated owner service at the pinned AI commit started with actual lifespan/model loading on localhost. All 58 `/classify` responses (including confidence/model version) and 54 `/v2/duplicates` responses matched the frozen benchmark. Status: `PASS_ACTUAL_HTTP_SERVICE_WITH_LIFESPAN`; production/network latency is not measured. The actual category names are from the inspected seed, not a verified production database catalog. Findings are ready for Thành Lê without changing his implementation.

### Later submissions: exact Windows intake procedure

Extract the private ZIP outside all Git worktrees. Preserve the sealed extraction. Copy it once to a **new** external review-version directory; never reuse an existing destination. Use actual file paths and reviewer names below. These commands are for future genuine inputs, not current blank templates.

```powershell
$env:PYTHONUTF8 = '1'
$repo = 'C:\Users\Admin\Documents\VastFix'
$python = Join-Path $repo '.venv/Scripts/python.exe'
$code = Join-Path $repo 'evaluation/duplicate-detection/independent-evaluation'
$runtime = Join-Path $env:USERPROFILE '.cache/codex-runtimes/codex-primary-runtime/dependencies/node'
$node = Join-Path $runtime 'bin/node.exe'
$env:ARTIFACT_TOOL_NODE_MODULES = Join-Path $runtime 'node_modules'
$sealed = 'C:\Users\Admin\Downloads\CP5_Sealed_Extraction'
$next = 'C:\Users\Admin\Downloads\CP5_Review_Next'
& $python -B "$sealed/verify.py" --repository $repo
if ($LASTEXITCODE -ne 0) { throw 'Sealed input verification failed' }
if (Test-Path -LiteralPath $next) { throw 'Use a new review version directory' }
Copy-Item -LiteralPath $sealed -Destination $next -Recurse
& $python -B "$code/final_review.py" --package $next --review-workbook 'C:\AUTHORIZED_INPUTS\Reviewed.xlsx'
& $python -B "$code/final_review.py" --package $next --manager-workbook 'C:\AUTHORIZED_INPUTS\Manager.xlsx'
# For independently completed packets only; set node/module paths to the documented Artifact Tool runtime:
& $node "$code/export_review.mjs" --labels-to-csv 'C:\AUTHORIZED_INPUTS\Reviewer_A.xlsx' --output 'C:\AUTHORIZED_INPUTS\Reviewer_A.csv'
& $node "$code/export_review.mjs" --labels-to-csv 'C:\AUTHORIZED_INPUTS\Reviewer_B.xlsx' --output 'C:\AUTHORIZED_INPUTS\Reviewer_B.csv'
& $python -B "$code/final_review.py" --package $next --left 'C:\AUTHORIZED_INPUTS\Reviewer_A.csv' --right 'C:\AUTHORIZED_INPUTS\Reviewer_B.csv' --reviewer-1 'ACTUAL_REVIEWER_A' --reviewer-2 'ACTUAL_REVIEWER_B' --exposure 'C:\AUTHORIZED_INPUTS\Verified_Exposure.json'
# Add --adjudication only for actual disagreements resolved by an eligible third reviewer.
```

Set `$node` to the installed Node executable and `ARTIFACT_TOOL_NODE_MODULES` to its Artifact Tool module directory before XLSX conversion; see the exporter setup in the evaluation README. Stop on any nonzero exit code. Pending forms can receive missing information; prior original wording and completed decisions are immutable. Pair labels can be extended with previously missing pairs, retaining every prior label/adjudication. Repeated identical imports leave state unchanged. Changed decisions require a separately versioned review package and an explicit audit, with prior package/decisions retained. Raw submissions and hash-addressed history remain separate from research labels. Manager IDs cannot be reused to change decisions.

These imports intentionally invalidate the copy's old seal. Do not describe it as the frozen v7 experiment, rerun over v7 outputs or overwrite its checksums. A changed dataset must use the existing `workflow.py verify-update`, validation, preparation, split and seal commands for a new dataset version; a genuinely unseen holdout must be collected and frozen before exposure. No observations are automatically mapped to benchmark clusters. New legitimate labels require the existing versioned labelled-evaluation workflow, not a silent relabel of v7. Validate and reseal only that new version after review. The present v7 reproduction command remains:

```powershell
& "$sealed/reproduce.ps1" -Repository $repo
& $python -B "$sealed/verify.py" --repository $repo --runtime-source (Join-Path $env:TEMP 'vastfix-ai-cp5-6416f67') --model-dir "$repo/.venv/models/multilingual-e5-small"
```

The new finalized delivery directory contains exactly one workbook and two ZIPs. The workbook is byte-identical to the previous validated 11-sheet workbook. The presentation table and figure captions derive from v7. The native PowerPoint chart retains its original historical v3 embedded source workbook, with exact values rechecked against v7; this deliberate provenance is documented in its notes and presentation manifest. Desktop Office execution remains NOT RUN. The Vietnamese script targets approximately 90 seconds, without claiming a recorded rehearsal.

For an actual reference review, the existing command creates a new dataset file without replacing the prior one:

```powershell
& $python -B "$code/workflow.py" verify-update --data "$sealed/benchmark/dataset.json" --decisions 'C:\AUTHORIZED_INPUTS\Reviewed.xlsx' --reviewer 'ACTUAL_REVIEWER' --reviewed-at 'ACTUAL_ISO_DATE' --new-version 'ACTUAL_NEW_DATASET_VERSION' --output 'C:\AUTHORIZED_INPUTS\New_Dataset.json'
& $python -B "$code/workflow.py" validate --data 'C:\AUTHORIZED_INPUTS\New_Dataset.json'
# After validated intake, freeze a distinct experiment; v7 is protected from replacement:
& $python -B "$code/final_benchmark.py" --package $next --experiment-id cp5-reviewed-input-v1 --ai-source (Join-Path $env:TEMP 'vastfix-ai-cp5-6416f67') --model-dir "$repo/.venv/models/multilingual-e5-small"
```

Use a different unused experiment ID for each changed input/configuration. This still measures scenario construction references unless a separately validated labelled evaluation is selected. The 45 pair labels support pair agreement and adjudication, not complete human ground truth for all 636 retrieval incidences. Do not claim human retrieval precision from sparse pair labels.

After validating a new review copy and its outputs, reseal that **copy only** using the existing package-manifest format (preserve the old seal inside its history first). The original downloaded ZIP remains unchanged:

```powershell
$priorSeal = Join-Path $next 'review/revisions/pre-import-seal.json'
if (Test-Path -LiteralPath $priorSeal) { throw 'Prior seal already archived; inspect the review version' }
New-Item -ItemType Directory -Force -Path (Split-Path $priorSeal) | Out-Null
Copy-Item -LiteralPath "$next/checksums.json" -Destination $priorSeal
@'
import pathlib, hashlib, json, sys
r = pathlib.Path(sys.argv[1]).resolve()
m = {'files': {p.relative_to(r).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
               for p in sorted(r.rglob('*')) if p.is_file() and p != r/'checksums.json'}}
(r/'checksums.json').write_text(json.dumps(m, indent=2)+'\n', encoding='utf-8')
'@ | & $python -B - $next
& $python -B "$next/verify.py" --repository $repo
```

For a newly collected dataset/holdout, validate its schema, sources and cluster/equipment split with the existing workflow before freezing. Keep original VF-OBS records separate until explicit evidence-backed cluster mapping exists. No additional source implementation is needed for intake, annotation agreement or versioned scenario reruns; an independent scientific claim still requires the missing human and unseen-data evidence.
