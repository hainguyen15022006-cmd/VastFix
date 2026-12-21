"""Export presentation figures from measured aggregate metrics only.

Optional plotting dependency: matplotlib. All outputs stay outside Git trees.
"""
import argparse
from pathlib import Path
from final_review import external_path
from workflow import load


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--metrics", type=Path, required=True)
    p.add_argument("--output", type=Path, required=True)
    args = p.parse_args()
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.ticker import PercentFormatter
    output = external_path(args.output)
    output.mkdir(parents=True, exist_ok=True)
    metrics = load(args.metrics)
    if metrics["ai_status"] != "RUN_ACTUAL_E5":
        raise ValueError("Figures require measured actual-E5 results")
    plt.rcParams.update({"font.family": "Arial", "font.size": 13, "axes.spines.top": False,
                         "axes.spines.right": False, "axes.titleweight": "bold", "svg.fonttype": "none"})
    colors = ["#233B50", "#336B87", "#7C9AAE"]

    def save(fig, name, caption):
        fig.text(.08, .025, caption, fontsize=10, color="#4B5563")
        fig.subplots_adjust(bottom=.25, top=.84, left=.09, right=.96)
        for suffix in ("png", "svg"):
            target = output / (name + "." + suffix)
            if target.exists():
                raise ValueError("Figure already exists; preserve the prior export")
            fig.savefig(target, dpi=300, facecolor="white")
        plt.close(fig)

    methods = ["location_only", "tfidf", "e5_max"]
    ranking = metrics["duplicates"]["all"]
    fig, ax = plt.subplots(figsize=(11, 6))
    for j, (key, title) in enumerate((("recall_at_3", "Recall@3"), ("recall_at_5", "Recall@5"), ("mrr_at_5", "MRR@5"))):
        bars = ax.bar([i + (j-1)*.25 for i in range(3)], [ranking[m][key] for m in methods], width=.23, label=title, color=colors[j])
        ax.bar_label(bars, labels=[f'{ranking[m][key]:.1%}' for m in methods], padding=4, fontsize=11)
    ax.set_xticks(range(3), ["Location", "TF-IDF", "E5 max"])
    ax.set_ylim(0, 1.18); ax.yaxis.set_major_formatter(PercentFormatter(1))
    ax.set_title("CP5 retrieval on previously exposed scenario data", pad=25)
    ax.legend(loc="upper left", bbox_to_anchor=(0, 1.08), ncol=3, frameon=False)
    e5 = ranking["e5_max"]
    fraction = e5["precision_fraction"]
    provenance = metrics["experiment_id"]
    save(fig, "retrieval_comparison", f'{provenance}: {e5["queries"]} queries, {e5["eligible_positive_queries"]} with eligible positives. Same snapshots.\nE5 precision: {fraction["numerator"]}/{fraction["denominator"]} known suggestions. Scenario references; human precision N/A.')

    groups = ["vi_vi", "en_en", "vi_en", "en_vi", "cross_language"]
    fig, ax = plt.subplots(figsize=(12, 6))
    for j, key in enumerate(("recall_at_3", "recall_at_5")):
        bars = ax.bar([i+(j-.5)*.35 for i in range(5)], [metrics["duplicates"][g]["e5_max"][key] for g in groups], .32, label="Recall@3" if j == 0 else "Recall@5", color=colors[j])
        ax.bar_label(bars, labels=[f'{v.get_height():.1%}' for v in bars], padding=3, fontsize=10)
    ax.set_xticks(range(5), [g.replace("_", "-").upper()+"\n"+str(metrics["duplicates"][g]["e5_max"]["eligible_positive_queries"])+" positive queries" for g in groups])
    ax.set_ylim(0, 1.18); ax.yaxis.set_major_formatter(PercentFormatter(1))
    ax.set_title("E5 max by query and candidate language", pad=25)
    ax.legend(loc="upper left", bbox_to_anchor=(0, 1.08), ncol=2, frameon=False)
    save(fig, "multilingual_retrieval", provenance + ": VI-EN and EN-VI combined by query; dependent scenario paraphrases.\nStructured-location protocol. No verified physical incidents.")

    profiles = ["cp4_frozen", "cp4_bank_cp5_margin", "cp5_names_cp4_margin", "cp5_runtime"]
    fig, ax = plt.subplots(figsize=(12, 6))
    for j, key in enumerate(("macro_f1", "coverage")):
        bars = ax.bar([i+(j-.5)*.35 for i in range(4)], [metrics["classification"][profile]["overall"][key] for profile in profiles], .32, color=colors[j], label="Macro-F1" if j == 0 else "Coverage")
        ax.bar_label(bars, labels=[f'{v.get_height():.1%}' for v in bars], padding=4, fontsize=11)
    ax.set_xticks(range(4), ["CP4 bank\nmargin .02", "CP4 bank\nmargin .08", "Catalog names\nmargin .02", "CP5 catalog names\nmargin .08"])
    ax.set_ylim(0, 1.15); ax.yaxis.set_major_formatter(PercentFormatter(1))
    ax.set_title("Classification is sensitive to prototypes and margin", pad=25)
    ax.legend(loc="upper left", bbox_to_anchor=(0, 1.08), ncol=2, frameon=False)
    classifier = metrics["classification"]["cp5_runtime"]["overall"]
    save(fig, "classification_profiles", f'{provenance}: {classifier["n"]} construction targets; CP5 abstentions {classifier["abstention_count"]}/{classifier["n"]}.\nApproved threshold/margin unchanged. Known-class abstentions are false negatives. Inspected seed names.')
    print(f"Exported three measured figures as 300 dpi PNG and editable SVG to {output}")


if __name__ == "__main__":
    main()
