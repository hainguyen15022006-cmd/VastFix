# cp5-config-audit-v7: aggregate error analysis

Dataset vastfix-cp4-scenario-reference-v1; canonical SHA-256 2ba044874f1e02ce9a6b8be63de13b8119de1d8c6abc077bec484ccf705870f9. Previously exposed scenarios, construction references, no independently verified physical incidents.

Primary: 54 queries, 45 positive queries, 108 positive query-Issue incidences and 636 candidate query-Issue incidences. E5 Recall@3=0.95, Recall@5=1.0, MRR@5=1.0. Known precision 108/256; 148 false-positive suggestions, 0 threshold-missed positives. These false suggestions are not actual manager merges.

All methods use the same query/candidate snapshots. Compatibility retains 58 queries and excludes 20 selected UNCERTAIN incidences from precision. VI-EN has eight no-suggestion queries; EN-EN has only nine positive queries. Scenario paraphrases are dependent, not evidence of field generalization.

Approved CP5 classification: 58 abstentions, Macro-F1=0, coverage=0/58. Rejections: threshold-only=0, margin-only=14, both=44, invalid input=0, implementation errors=0. Top-one min/max/mean=0.798283233/0.870116542/0.836384150; margin min/median/max=0.000510322/0.007609284/0.041833933. All margins are below .08. Actual owner HTTP service startup and all 58 classify / 54 duplicate responses reproduce the benchmark. No tuning or owner-code changes.

V7 fixes CSV provenance and adds diagnostic/import checks. V6 measured JSON was correct, but its CSV copied the v3 identifier from the historical export helper. V3/v6 are preserved unchanged. Current CSVs derive from current JSON/configuration, with strict cross-file validation.

Independent human precision, kappa and human manager false-merge rate remain N/A. Detailed IDs/examples stay in the private package.
