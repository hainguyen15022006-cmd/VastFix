# CP5 aggregate error analysis

54 structured-location queries, 45 positive queries, 108 positive Issue incidences. E5 max selects all 108 positives and 148 known non-duplicates at .35, giving 108/256 precision. Ranking recall alone hides the false-suggestion burden.

The 58-query compatibility protocol also selects 20 UNCERTAIN suggestions, excluded from precision. Exact scenario equipment/location metadata and dependent paraphrases limit generalization. VI-EN has eight no-suggestion queries; EN-EN has nine positive queries.

The CP5 seed-name classifier at .85/.08 abstains on 58/58. The largest measured margin is .04184, below .08. No holdout tuning is performed. Frozen CP4 prototypes at .85/.02 reproduce macro-F1 .8066.

All labels are construction references pending review. Human precision, kappa and manager false-merge rate are N/A. Detailed examples and report IDs remain private. See the CP5 handoff for definitions and denominators.
