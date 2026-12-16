"""Train the Step 7 classification head using labeled Vietnamese text."""

import argparse
import csv
import io
import json
import sys
from collections import Counter, defaultdict
from hashlib import file_digest
from pathlib import Path
from zipfile import ZipFile

import numpy as np
from sklearn.feature_extraction.text import TfidfTransformer
from sklearn.linear_model import SGDClassifier

SERVICE_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(SERVICE_ROOT))

from app.content_moderation import engine
from app.content_moderation.classification_head import count_text_features


def fingerprint(text):
    return "".join(char for char in engine.fold_accents(text) if char.isalnum()) or text


def academic_posts(path):
    for line in path.read_text(encoding="utf-8").splitlines():
        post = json.loads(line)
        if post["tags"]:
            yield engine.clean_text(post["title"] + "\n" + post["content"])


def read_training_data(archive, academic_train, academic_holdout, excluded_csv):
    excluded = {fingerprint(text) for text in academic_posts(academic_holdout)}
    if excluded_csv:
        with excluded_csv.open(encoding="utf-8-sig", newline="") as file:
            for row in csv.DictReader(file):
                excluded.add(fingerprint(engine.clean_text(row["title"] + "\n" + row["content"])))

    groups = defaultdict(set)
    with ZipFile(archive) as bundle:
        with bundle.open("data_train.csv") as source:
            for row in csv.DictReader(io.TextIOWrapper(source, encoding="utf-8-sig")):
                text = engine.clean_text(row["text"])
                key = fingerprint(text)
                if text and key not in excluded and row["label"] in engine.LABELS:
                    groups[key].add((row["label"], text))

    original = []
    for group in groups.values():
        if len({label for label, _ in group}) == 1:
            label, text = max(group, key=lambda item: (len(item[1]), item[1]))
            original.append((text, label))
    academic = [(text, "CLEAN") for text in academic_posts(academic_train) if fingerprint(text) not in excluded]
    return original, academic


def train_classifier(original, academic):
    counts = Counter(label for _, label in original)
    if set(counts) != set(engine.LABELS):
        raise ValueError("Tập huấn luyện cần đủ bốn nhãn của Step 7.")
    records = original + academic
    labels = [label for _, label in records]
    weights = np.asarray([
        (counts["CLEAN"] / counts[label]) ** 0.5 * (6.0 if index >= len(original) else 1.0)
        for index, label in enumerate(labels)
    ], dtype=np.float64)
    tfidf = TfidfTransformer(sublinear_tf=True)
    features = tfidf.fit_transform(count_text_features([text for text, _ in records]))
    model = SGDClassifier(
        loss="log_loss", alpha=0.000025, max_iter=45, random_state=1129, average=True,
    ).fit(features, labels, sample_weight=weights)
    order = [list(model.classes_).index(label) for label in engine.LABELS]
    return {
        "idf": tfidf.idf_.astype(np.float32),
        "coefficients": model.coef_[order].astype(np.float32),
        "intercepts": model.intercept_[order].astype(np.float32),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset_zip", type=Path)
    parser.add_argument("--exclude-csv", type=Path)
    parser.add_argument("--model-dir", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    args = parser.parse_args()

    academic = SERVICE_ROOT / "ai-lab" / "data"
    original, supplement = read_training_data(
        args.dataset_zip, academic / "train.jsonl", academic / "test_external.jsonl", args.exclude_csv,
    )
    checkpoint = engine.checkpoint_sha256(args.model_dir)
    parameters = train_classifier(original, supplement)
    args.output_dir.mkdir(parents=True, exist_ok=True)
    weights = args.output_dir / "classification_head.npz"
    np.savez_compressed(weights, **parameters)
    with weights.open("rb") as artifact:
        config = {
            "checkpoint_sha256": checkpoint,
            "classifier_sha256": file_digest(artifact, "sha256").hexdigest(),
            "label_order": engine.LABELS,
            "weight": 0.5,
        }
    (args.output_dir / "classification_head.json").write_text(
        json.dumps(config, indent=2) + "\n", encoding="utf-8",
    )
    print(json.dumps({"original_rows": len(original), "academic_rows": len(supplement), **config}))


if __name__ == "__main__":
    main()
