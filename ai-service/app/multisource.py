"""Rank an authorized snapshot, taking the best source score per effective issue."""
from .ranking import score_candidates
from .schemas import IssueSuggestion


def rank_issues(request, scorer, min_score, **options):
    sources = {candidate.report_id.lower(): candidate for candidate in request.candidates}
    by_issue = {}
    for suggestion in score_candidates(request, scorer, min_score, **options):
        source = sources[suggestion.report_id.lower()]
        key = source.issue_id.lower()
        if key not in by_issue:
            by_issue[key] = IssueSuggestion(
                **suggestion.model_dump(), issue_id=source.issue_id,
            )
    return list(by_issue.values())[:min(request.limit, 5)]
