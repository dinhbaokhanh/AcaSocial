"""Compare Step 7 review thresholds using separate validation and test samples."""

import argparse
import csv
import json
import sys
from collections import Counter, defaultdict
from dataclasses import asdict, replace
from math import inf, nextafter
from pathlib import Path
from typing import NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from app.content_moderation import engine

SPLITS = ("validation", "test")
LABELS = (*engine.LABELS, "THREAT", "PRIVACY")
COLUMNS = {"split", "label", "title", "content"}


class Sample(NamedTuple):
    text: str
    label: str


class ScoredSample(NamedTuple):
    label: str
    violation_score: float
    requires_review: bool


def read_samples(path):
    samples = {split: [] for split in SPLITS}
    fingerprints = {}
    groups = {}
    seen = {}
    with path.open(encoding="utf-8-sig", newline="") as csv_file:
        rows = csv.DictReader(csv_file)
        if not COLUMNS.issubset(rows.fieldnames or ()):
            raise ValueError("CSV phải có các cột split, label, title và content.")
        for row in rows:
            split = (row["split"] or "").strip().lower()
            label = (row["label"] or "").strip().upper()
            content = row["content"] or ""
            if split not in samples or label not in LABELS or not content.strip():
                raise ValueError(f"Dòng {rows.line_num} có split, label hoặc content không hợp lệ.")

            text = engine.clean_text((row["title"] or "") + "\n" + content)
            if not text:
                raise ValueError(f"Dòng {rows.line_num} trống sau khi chuẩn hóa.")
            fingerprint = "".join(c for c in engine.fold_accents(text) if c.isalnum()) or text
            group = (row.get("group") or "").strip()
            if fingerprints.setdefault(fingerprint, split) != split or (
                group and groups.setdefault(group, split) != split
            ):
                raise ValueError(f"Dòng {rows.line_num} trùng nội dung hoặc nhóm giữa validation và test.")
            if text in seen:
                if seen[text] != label:
                    raise ValueError(f"Dòng {rows.line_num} có nhãn mâu thuẫn với một nội dung đã có.")
                continue
            seen[text] = label
            samples[split].append(Sample(text, label))

    for split, records in samples.items():
        if not any(r.label == "CLEAN" for r in records) or not any(r.label != "CLEAN" for r in records):
            raise ValueError(f"Tập {split} cần có cả bài hợp lệ và bài vi phạm để đo precision/recall.")
    return samples


def score_samples(records, score, thresholds):
    # At this threshold only a policy override or a score of 1 can require review.
    maximum = replace(thresholds, high_precision=None, high_recall=1.0)
    scored = []
    for text, label in records:
        decision = engine.make_decision(score(text), maximum, text=text)
        scored.append(ScoredSample(label, decision["violation_score"], decision["route"] != "low_risk"))
    return scored


def review_route(sample, thresholds):
    route = thresholds.route(sample.violation_score)
    if route == "low_risk" and sample.requires_review:
        return "review"
    return route


def metrics(samples, thresholds):
    counts = defaultdict(Counter)
    for sample in samples:
        counts[sample.label][review_route(sample, thresholds)] += 1
    by_label = {}
    for label, routes in sorted(counts.items()):
        by_label[label] = {
            "total": sum(routes.values()),
            "reviewed": routes["review"] + routes["review_high"],
            "priority": routes["review_high"],
            "low_risk": routes["low_risk"],
        }
    false_positives = by_label["CLEAN"]["reviewed"]
    true_positives = sum(count["reviewed"] for label, count in by_label.items() if label != "CLEAN")
    false_negatives = sum(count["low_risk"] for label, count in by_label.items() if label != "CLEAN")
    return {
        "false_positives": false_positives,
        "true_positives": true_positives,
        "false_negatives": false_negatives,
        "review_precision": true_positives / (true_positives + false_positives)
        if true_positives + false_positives else None,
        "review_recall": true_positives / (true_positives + false_negatives),
        "by_label": by_label,
    }


def choose_threshold(validation, baseline):
    limit = baseline.high_precision if baseline.high_precision is not None else 1.0
    transitions = defaultdict(Counter)
    for sample in validation:
        if (
            not sample.requires_review
            and sample.violation_score < limit
            and review_route(sample, baseline) != "low_risk"
        ):
            transitions[sample.violation_score][sample.label] += 1

    # Raising a threshold can only remove reviews. Stop before losing a known violation.
    selected = baseline
    for score, labels in sorted(transitions.items()):
        if set(labels) != {"CLEAN"}:
            break
        selected = replace(baseline, high_recall=nextafter(score, inf))
    return selected


def compare(samples, baseline):
    candidate = choose_threshold(samples["validation"], baseline)
    results = {}
    for split in SPLITS:
        results[split] = {
            "baseline": metrics(samples[split], baseline),
            "candidate": metrics(samples[split], candidate),
        }
    test = results["test"]
    fewer_false_positives = test["candidate"]["false_positives"] < test["baseline"]["false_positives"]
    preserves_violations = all(
        label == "CLEAN" or test["candidate"]["by_label"][label]["reviewed"] >= counts["reviewed"]
        for label, counts in test["baseline"]["by_label"].items()
    )
    return {
        "baseline_thresholds": asdict(baseline),
        "candidate_thresholds": asdict(candidate),
        "candidate_for_shadow": fewer_false_positives and preserves_violations,
        **results,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset", type=Path)
    parser.add_argument("--model-dir", type=Path, default=engine.MODERATION_DIR / "model")
    parser.add_argument("--thresholds", type=Path, default=engine.MODERATION_DIR / "thresholds.json")
    options = parser.parse_args()
    try:
        samples = read_samples(options.dataset)
        baseline = engine.Thresholds(**json.loads(options.thresholds.read_text(encoding="utf-8")))
    except (OSError, TypeError, ValueError) as error:
        parser.error(str(error))

    score = engine.load_scorer(options.model_dir)
    scored = {split: score_samples(records, score, baseline) for split, records in samples.items()}
    report = compare(scored, baseline)
    report["checkpoint_sha256"] = engine.checkpoint_sha256(options.model_dir)
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
