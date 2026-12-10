"""Gán tag bằng embedding đa ngôn ngữ: zeroshot, prototype, logreg.

    python ai-lab/scripts/embedding.py [tên-model]
"""
import itertools
import sys

import numpy as np
from sentence_transformers import SentenceTransformer
from sklearn.linear_model import LogisticRegression
from sklearn.multiclass import OneVsRestClassifier
from sklearn.preprocessing import MultiLabelBinarizer

from common import eval_splits, expand_teencode, finalize_tags, load_split, load_taxonomy, write_predictions
from evaluate import SUMMARY_HEADER, evaluate, selection_score, summary_row

DEFAULT_MODEL = "intfloat/multilingual-e5-base"
NONE = "_none"  # lớp giả cho bài lạc đề
NONE_DOC = ("Đời sống sinh viên không liên quan môn chuyên ngành: ăn uống, phòng trọ, ký túc xá, gửi xe, "
            "thủ tục, học bổng, lịch thi, môn đại cương, tiếng Anh, thể thao, câu lạc bộ, du lịch, mua bán đồ cũ.")


def embed(model, texts, prefix):
    return model.encode([prefix + t for t in texts], normalize_embeddings=True, batch_size=32)


def tag_doc(t):
    return expand_teencode(f"{t['name']}. {t['description']} Từ khóa: {', '.join(t['keywords'])}")


def post_doc(row):
    return expand_teencode(row["title"] + ". " + row["content"])


def decode_similarity(sims, slugs, tags, min_sim, margin):
    preds = []
    for row in sims:
        best = int(row.argmax())
        if slugs[best] == NONE or row[best] < min_sim:
            preds.append([])
            continue
        preds.append(finalize_tags([(slugs[i], s) for i, s in enumerate(row)
                                    if slugs[i] != NONE and s >= row[best] - margin], tags))
    return preds


def decode_proba(probs, slugs, tags, threshold):
    preds = []
    for row in probs:
        if slugs[int(row.argmax())] == NONE:
            preds.append([])
            continue
        preds.append(finalize_tags([(slugs[i], p) for i, p in enumerate(row)
                                    if slugs[i] != NONE and p >= threshold], tags))
    return preds


def tune(dev_gold, tags, candidates, decode_fn):
    return max(candidates, key=lambda c: selection_score(evaluate(dev_gold, decode_fn(*c), tags)))


def main():
    model_name = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_MODEL
    model = SentenceTransformer(model_name)
    prefix = "query: " if "e5" in model_name else ""  # họ e5 cần tiền tố "query: "
    short = model_name.split("/")[-1]

    tags = load_taxonomy()
    slugs = sorted(tags) + [NONE]
    docs = {**{s: tag_doc(t) for s, t in tags.items()}, NONE: NONE_DOC}
    rows_of = {name: load_split(name) for name in ["train"] + eval_splits()}
    train = rows_of["train"]
    tag_emb = embed(model, [docs[s] for s in slugs], prefix)
    emb = {name: embed(model, [post_doc(r) for r in rows], prefix) for name, rows in rows_of.items()}
    gold = {name: [r["tags"] for r in rows] for name, rows in rows_of.items()}

    train_labels = [r["tags"] or [NONE] for r in train]

    # Prototype: mô tả tag + bài train mang tag đó.
    protos = []
    for i, s in enumerate(slugs):
        members = [emb["train"][j] for j, labels in enumerate(train_labels) if s in labels]
        v = np.mean([tag_emb[i]] + members, axis=0)
        protos.append(v / np.linalg.norm(v))
    protos = np.array(protos)

    # LogReg trên embedding.
    mlb = MultiLabelBinarizer(classes=slugs)
    x = np.vstack([emb["train"], tag_emb])
    y = mlb.fit_transform(train_labels + [[s] for s in slugs])
    clf = OneVsRestClassifier(LogisticRegression(C=10, class_weight="balanced", max_iter=3000)).fit(x, y)

    sim_grid = list(itertools.product(np.arange(0.70, 0.92, 0.01), (0.0, 0.01, 0.02, 0.03)))
    methods = {
        "zeroshot": (lambda split: emb[split] @ tag_emb.T, decode_similarity, sim_grid),
        "prototype": (lambda split: emb[split] @ protos.T, decode_similarity, sim_grid),
        "logreg": (lambda split: clf.predict_proba(emb[split]), decode_proba, [(t,) for t in np.arange(0.10, 0.70, 0.05)]),
    }

    print(f"Model embedding: {model_name}\n")
    print(SUMMARY_HEADER)
    for name, (scores_fn, decode, grid) in methods.items():
        dev_scores = scores_fn("dev")
        params = tune(gold["dev"], tags, grid, lambda *p: decode(dev_scores, slugs, tags, *p))
        for split in eval_splits():
            preds = decode(scores_fn(split), slugs, tags, *params)
            write_predictions(rows_of[split], preds, f"emb-{short}-{name}_{split}")
            label = f"{name} / {split}"
            print(summary_row(label, evaluate(gold[split], preds, tags)), "  params=", tuple(round(float(p), 2) for p in params))


if __name__ == "__main__":
    main()
