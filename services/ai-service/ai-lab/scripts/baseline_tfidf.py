"""Baseline TF-IDF + Logistic Regression.

    python ai-lab/scripts/baseline_tfidf.py
"""
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.multiclass import OneVsRestClassifier
from sklearn.pipeline import make_pipeline, make_union
from sklearn.preprocessing import MultiLabelBinarizer

from common import eval_splits, finalize_tags, load_split, load_taxonomy, normalize, post_text, write_predictions
from evaluate import SUMMARY_HEADER, evaluate, selection_score, summary_row

THRESHOLDS = np.arange(0.10, 0.65, 0.05)


def build_model():
    features = make_union(
        TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), sublinear_tf=True, min_df=1),
        TfidfVectorizer(analyzer="word", ngram_range=(1, 2), sublinear_tf=True, min_df=1),
    )
    clf = OneVsRestClassifier(LogisticRegression(C=1, class_weight="balanced", max_iter=3000))
    return make_pipeline(features, clf)


def taxonomy_docs(tags):
    """Mỗi tag thành một bài train giả từ name, description, keywords."""
    docs = [normalize(t["name"] + " . " + t["description"] + " . " + " , ".join(t["keywords"])) for t in tags.values()]
    return docs, [[slug] for slug in tags]


def decode(probs, classes, threshold, tags):
    preds = []
    for row in probs:
        scored = [(classes[i], p) for i, p in enumerate(row) if p >= threshold]
        preds.append(finalize_tags(scored, tags))
    return preds


def main():
    tags = load_taxonomy()
    train, dev = load_split("train"), load_split("dev")

    mlb = MultiLabelBinarizer(classes=sorted(tags))
    aug_x, aug_y = taxonomy_docs(tags)
    x_train = [post_text(r) for r in train] + aug_x
    y_train = mlb.fit_transform([r["tags"] for r in train] + aug_y)
    model = build_model().fit(x_train, y_train)

    dev_probs = model.predict_proba([post_text(r) for r in dev])
    dev_gold = [r["tags"] for r in dev]
    best = max(THRESHOLDS, key=lambda t: selection_score(evaluate(dev_gold, decode(dev_probs, mlb.classes_, t, tags), tags)))
    print(f"Ngưỡng chọn trên dev: {best:.2f}\n")

    print(SUMMARY_HEADER)
    for split in eval_splits():
        rows = load_split(split)
        probs = model.predict_proba([post_text(r) for r in rows])
        preds = decode(probs, mlb.classes_, best, tags)
        write_predictions(rows, preds, f"tfidf_{split}")
        print(summary_row(f"tfidf / {split}", evaluate([r["tags"] for r in rows], preds, tags)))


if __name__ == "__main__":
    main()
