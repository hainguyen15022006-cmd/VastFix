# Evaluation error analysis

Human-reviewed scenario references; independent double annotation pending. Previously observed test; not a final holdout.

Query categories are actual frozen dev-trained predictions. Location-only is reported separately. No gold query categories are supplied.
The v1 dev-selected thresholds are carried forward unchanged. Dev resubstitution is optimistic; leave-one-cluster-out dev diagnostics test this limitation without retuning from test.

## Classification: lexical
- Test decision reasons: {'BELOW_THRESHOLD': 50}.
- Dev resubstitution macro-F1: 1.0; dev leave-one-cluster-out macro-F1: 0.0.
- CIVIL: support=12, recall=0.0000, F1=0.0000.
- ELECTRICAL: support=12, recall=0.0000, F1=0.0000.
- HVAC: support=12, recall=0.0000, F1=0.0000.
- PLUMBING: support=12, recall=0.0000, F1=0.0000.
## Classification: e5
- Test decision reasons: {'BELOW_THRESHOLD': 28, 'ACCEPTED': 18, 'INSUFFICIENT_MARGIN': 4}.
- Dev resubstitution macro-F1: 1.0; dev leave-one-cluster-out macro-F1: 0.3882488479262673.
- CIVIL: support=12, recall=0.2500, F1=0.4000.
- ELECTRICAL: support=12, recall=0.4167, F1=0.5556.
- HVAC: support=12, recall=0.0000, F1=0.0000.
- PLUMBING: support=12, recall=0.7500, F1=0.8571.

## Duplicate detection

Same candidate IDs and ordering for every method. Recall uses all eligible positives; MRR cutoff 5. Precision excludes UNCERTAIN, reports known/unknown denominators and uses top-five suggestions at .35. No-suggestion cases remain counted.
- location_only: known selected=136; uncertain selected=0; reference precision=0.8676470588235294; no suggestions=8.
- location_category: known selected=146; uncertain selected=5; reference precision=0.8082191780821918; no suggestions=6.
- tfidf: known selected=41; uncertain selected=0; reference precision=0.7317073170731707; no suggestions=20.
- e5: known selected=226; uncertain selected=10; reference precision=0.5221238938053098; no suggestions=0.

Private case analysis covers different equipment in one area, different floors, recurrence, ambiguous reports and cross-language cases. Repaired/recurrent light episodes remain dev-only; the test aggregate does not measure those dev examples. Human reference review confirms plausibility and reference relationships, not physical occurrence or inter-annotator agreement.
