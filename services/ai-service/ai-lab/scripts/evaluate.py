"""Các chỉ số đánh giá dùng chung.

    python ai-lab/scripts/evaluate.py ai-lab/outputs/tfidf_test.jsonl
"""
import json
import sys
from pathlib import Path

from common import load_taxonomy


def _prf(tp, fp, fn):
    p = tp / (tp + fp) if tp + fp else 0.0
    r = tp / (tp + fn) if tp + fn else 0.0
    f = 2 * p * r / (p + r) if p + r else 0.0
    return p, r, f


def _multilabel_scores(gold_sets, pred_sets):
    labels = sorted(set().union(*gold_sets, *pred_sets))
    tp_all = fp_all = fn_all = 0
    per_label = {}
    for label in labels:
        tp = sum(1 for g, p in zip(gold_sets, pred_sets) if label in g and label in p)
        fp = sum(1 for g, p in zip(gold_sets, pred_sets) if label not in g and label in p)
        fn = sum(1 for g, p in zip(gold_sets, pred_sets) if label in g and label not in p)
        per_label[label] = _prf(tp, fp, fn) + (tp + fn,)
        tp_all, fp_all, fn_all = tp_all + tp, fp_all + fp, fn_all + fn
    macro = sum(v[2] for v in per_label.values()) / len(per_label) if per_label else 0.0
    exact = sum(1 for g, p in zip(gold_sets, pred_sets) if g == p) / len(gold_sets)
    return {"micro_f1": _prf(tp_all, fp_all, fn_all)[2], "macro_f1": macro, "exact_match": exact,
            "per_label": per_label}


def evaluate(gold, pred, tags):
    """gold, pred: list[list[slug]] cùng thứ tự."""
    course = lambda slugs: {tags[s]["parent"] or s for s in slugs}
    gold_c, pred_c = [course(g) for g in gold], [course(p) for p in pred]
    gold_t, pred_t = [set(g) for g in gold], [set(p) for p in pred]

    tp = sum(1 for g, p in zip(gold, pred) if not g and not p)
    fp = sum(1 for g, p in zip(gold, pred) if g and not p)
    fn = sum(1 for g, p in zip(gold, pred) if not g and p)
    op, orc, of = _prf(tp, fp, fn)

    return {
        "course": _multilabel_scores(gold_c, pred_c),
        "tag": _multilabel_scores(gold_t, pred_t),
        "offtopic": {"precision": op, "recall": orc, "f1": of},
        "n": len(gold),
    }


def selection_score(m):
    """Điểm dùng để chọn siêu tham số trên dev."""
    return (m["tag"]["micro_f1"] + m["offtopic"]["f1"]) / 2


def summary_row(name, m):
    return (f"{name:<22}{m['course']['exact_match']:>8.3f}{m['course']['macro_f1']:>8.3f}"
            f"{m['tag']['micro_f1']:>8.3f}{m['tag']['macro_f1']:>8.3f}{m['tag']['exact_match']:>8.3f}"
            f"{m['offtopic']['f1']:>8.3f}")


SUMMARY_HEADER = (f"{'':<22}{'Môn':>16}{'Nhãn':>24}{'Lạc đề':>8}\n"
                  f"{'Model':<22}{'exact':>8}{'macroF1':>8}{'microF1':>8}{'macroF1':>8}{'exact':>8}{'F1':>8}")


def print_report(name, m):
    print(SUMMARY_HEADER)
    print(summary_row(name, m))
    print(f"\nTừng nhãn ({name}, n={m['n']}):  P / R / F1 / support")
    for label, (p, r, f, sup) in m["tag"]["per_label"].items():
        print(f"  {label:<26}{p:.2f} / {r:.2f} / {f:.2f} / {sup}")


if __name__ == "__main__":
    tags = load_taxonomy()
    rows = [json.loads(l) for l in Path(sys.argv[1]).read_text(encoding="utf-8").splitlines() if l.strip()]
    print_report(Path(sys.argv[1]).stem, evaluate([r["gold"] for r in rows], [r["pred"] for r in rows], tags))
