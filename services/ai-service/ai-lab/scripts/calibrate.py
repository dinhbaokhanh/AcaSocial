"""Chọn ngưỡng gợi ý tag cho service.

    python ai-lab/scripts/calibrate.py
"""
import random
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))  # services/ai-service, để import app.*
from sentence_transformers import SentenceTransformer

from app.config import MODEL_NAME
from app.tagger import NONE, PrototypeTagger, post_doc
from common import load_split, strip_accents

CONFIGS = [  # (min_similarity, related_max_gap, max_related)
    (0.0, 1.0, 4),
    (0.88, 0.005, 2),
    (0.89, 0.005, 2),
    (0.89, 0.01, 2),
    (0.89, 0.0, 0),
]


def gibberish(seed=0):
    rnd = random.Random(seed)
    syll = "ba ca da ma na la ta xa qua kha nga nha tra thi phu kho ngh uyen oang".split()
    words = "con mèo đi học hôm nay trời mưa to quá bạn ơi ăn cơm chưa nhà xa lắm".split()
    mash = lambda n: " ".join("".join(rnd.choice("asdfghjklqwertyuiopzxcvbnm") for _ in range(rnd.randint(2, 9)))
                              for _ in range(n))
    out = []
    for n in [3, 6, 12, 25, 60, 150]:
        for _ in range(4):
            out.append(("gõ phím", mash(max(n // 2, 1)), mash(n)))
            out.append(("âm tiết", " ".join(rnd.choices(syll, k=4)), " ".join(rnd.choices(syll, k=n))))
            out.append(("từ xáo trộn", " ".join(rnd.choices(words, k=4)), " ".join(rnd.choices(words, k=n))))
    out += [("lặp", "aaaaaaaaaaaa", "a" * 30), ("lặp", "test test", "test " * 6), ("số", "123123", "123" * 8),
            ("dấu câu", "?????", "....!!!!" * 3), ("lặp", "asdf", "asdfasdfasdf asdf asdf asdf"),
            ("chào hỏi", "hello", "xin chào mọi người nhé hihi")]
    return [{"group": "linh tinh", "title": t, "content": c, "tags": []} for _, t, c in out]


def main():
    tagger = PrototypeTagger.load(SentenceTransformer(MODEL_NAME))
    rows = []
    for split in ["dev", "test", "test_external"]:
        for r in load_split(split):
            kind = "học thuật" if r["tags"] else "lạc đề"
            rows.append({**r, "group": f"{kind} / có dấu"})
            rows.append({**r, "group": f"{kind} / không dấu", "title": strip_accents(r["title"]),
                         "content": strip_accents(r["content"])})
    rows += gibberish()

    docs = [post_doc(r["title"], r["content"]) for r in rows]
    embeddings = tagger.embed(docs)
    sims = embeddings @ tagger.prototypes.T
    tag_cols = [i for i, s in enumerate(tagger.slugs) if s != NONE]
    by_group = defaultdict(list)
    for r, s in zip(rows, sims):
        by_group[r["group"]].append(float(s[tag_cols].max()))
    print("Cosine cao nhất với prototype tag:")
    for g, v in by_group.items():
        print(f"  {g:22s} n={len(v):3d} min={min(v):.3f} p10={np.percentile(v, 10):.3f} "
              f"median={np.median(v):.3f} max={max(v):.3f}")

    cached = dict(zip(docs, embeddings))
    tagger.embed = lambda texts: np.stack([cached[t] for t in texts])
    subject = lambda s: tagger.tags[s]["parent"] or s
    for min_sim, gap, max_related in CONFIGS:
        tagger.min_similarity, tagger.related_max_gap, tagger.max_related = min_sim, gap, max_related
        print(f"\nmin_similarity={min_sim} related_max_gap={gap} max_related={max_related}")
        stats = defaultdict(lambda: defaultdict(int))
        for r in rows:
            res = tagger.analyze(r["title"], r["content"])
            d, gold = stats[r["group"]], {subject(t) for t in r["tags"]}
            d["n"] += 1
            d["gợi ý"] += bool(res.tags)
            d["chính đúng môn"] += sum(subject(s.slug) in gold for s in res.tags)
            d["chính"] += len(res.tags)
            d["phụ đúng"] += sum(s.slug in r["tags"] or s.slug in gold for s in res.related)
            d["phụ"] += len(res.related)
        for g, d in stats.items():
            print(f"  {g:22s} có gợi ý {d['gợi ý']:3d}/{d['n']:3d}   tag chính đúng môn {d['chính đúng môn']:3d}/{d['chính']:3d}"
                  f"   tag phụ đúng {d['phụ đúng']:3d}/{d['phụ']:3d}")


if __name__ == "__main__":
    main()
