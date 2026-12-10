"""Baseline so khớp từ khóa trong taxonomy.

    python ai-lab/scripts/baseline_keyword.py
"""
import re

from common import (canonical_accented, eval_splits, finalize_tags, has_accents, load_split, load_taxonomy,
                    normalize, post_text, write_predictions)
from evaluate import SUMMARY_HEADER, evaluate, summary_row


def _pattern(term):
    return re.compile(r"(?<!\w)" + re.escape(term) + r"(?!\w)")


def build_patterns(tags):
    """Mỗi tag -> list (pattern có dấu, pattern không dấu)."""
    patterns = {}
    for slug, t in tags.items():
        terms = set(t["keywords"]) | {t["name"]}
        patterns[slug] = [(_pattern(canonical_accented(term)), _pattern(normalize(term))) for term in terms if term]
    return patterns


def predict(rows, tags, patterns):
    preds = []
    for row in rows:
        raw = row["title"] + " . " + row["content"]
        accented, plain = has_accents(raw), post_text(row)
        text = canonical_accented(raw) if accented else plain
        scored = [(slug, sum(1 for acc, pln in pats if (acc if accented else pln).search(text)))
                  for slug, pats in patterns.items()]
        preds.append(finalize_tags([(s, sc) for s, sc in scored if sc >= 1], tags))
    return preds


def main():
    tags = load_taxonomy()
    patterns = build_patterns(tags)
    print(SUMMARY_HEADER)
    for split in eval_splits():
        rows = load_split(split)
        preds = predict(rows, tags, patterns)
        write_predictions(rows, preds, f"keyword_{split}")
        print(summary_row(f"keyword / {split}", evaluate([r["tags"] for r in rows], preds, tags)))


if __name__ == "__main__":
    main()
