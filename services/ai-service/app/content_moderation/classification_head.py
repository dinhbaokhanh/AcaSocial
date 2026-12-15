"""Text features and a trained local classifier for moderation labels."""

from hashlib import file_digest
from json import loads

import numpy as np
from scipy.sparse import hstack
from scipy.special import expit
from sklearn.feature_extraction.text import HashingVectorizer, TfidfTransformer

WORD_FEATURES = 65_536
CHARACTER_FEATURES = 131_072


def count_text_features(texts):
    word = HashingVectorizer(
        n_features=WORD_FEATURES, alternate_sign=False, norm=None, analyzer="word",
        ngram_range=(1, 2), dtype=np.float32,
    )
    character = HashingVectorizer(
        n_features=CHARACTER_FEATURES, alternate_sign=False, norm=None, analyzer="char_wb",
        ngram_range=(2, 5), dtype=np.float32,
    )
    return hstack((word.transform(texts), character.transform(texts)), format="csr")


class ClassificationHead:
    def __init__(self, idf, coefficients, intercepts, weight, digest):
        self.tfidf = TfidfTransformer(sublinear_tf=True)
        self.tfidf.idf_ = idf
        self.coefficients = coefficients
        self.intercepts = intercepts
        self.weight = weight
        self.sha256 = digest

    def score(self, text, base_scores):
        features = self.tfidf.transform(count_text_features([text]))
        logits = (features @ self.coefficients.T)[0] + self.intercepts
        probabilities = expit(logits.astype(np.float64))
        probabilities /= probabilities.sum()
        return tuple(float(value) for value in (
            (1 - self.weight) * np.asarray(base_scores) + self.weight * probabilities
        ))


def load_classification_head(model_dir, checkpoint, labels):
    config = loads((model_dir / "classification_head.json").read_text(encoding="utf-8"))
    weight = config["weight"]
    if (
        config["checkpoint_sha256"] != checkpoint
        or tuple(config["label_order"]) != labels
        or type(weight) not in (int, float) or not 0 < weight <= 1
    ):
        raise ValueError("Cấu hình bộ phân loại không khớp checkpoint Step 7.")
    path = model_dir / "classification_head.npz"
    with path.open("rb") as artifact:
        digest = file_digest(artifact, "sha256").hexdigest()
    if digest != config["classifier_sha256"]:
        raise ValueError("SHA-256 của bộ phân loại kiểm duyệt không khớp cấu hình.")

    with np.load(path, allow_pickle=False) as artifact:
        expected_shapes = {
            "idf": (WORD_FEATURES + CHARACTER_FEATURES,),
            "coefficients": (len(labels), WORD_FEATURES + CHARACTER_FEATURES),
            "intercepts": (len(labels),),
        }
        for name, shape in expected_shapes.items():
            values = artifact[name]
            if values.shape != shape or values.dtype != np.float32 or not np.isfinite(values).all():
                raise ValueError(f"Tham số {name} của bộ phân loại không hợp lệ.")
        return ClassificationHead(artifact["idf"], artifact["coefficients"], artifact["intercepts"], weight, digest)
