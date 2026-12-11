# CP4 error analysis

CP3 all exposed dev. New holdout constructed by evaluator, not independent real-world. New human review and independent annotation pending. No production transaction evidence.

See the single [CP4 handoff](../../../../../docs/Checkpoint4_Data_Evaluation.md) for methodology and owner actions.

Low suggestion precision at .35 remains the major retrieval issue. Exact location/detail strongly aid full ranking; semantic-only and no-location/detail ablations are substantially weaker. Max/centroid add no measured benefit over a representative on this scenario holdout.
E5 category abstention is concentrated in Vietnamese and CIVIL/HVAC. The lexical classifier performs better on these recurring scenario report types. Do not generalize this to real campus traffic.
All private ID/text-linked errors, recurrence/merge/reverse snapshots, source-count diagnostics and classification predictions are in the private package. Human precision, kappa and actual operational incorrect-merge rate remain unavailable.
