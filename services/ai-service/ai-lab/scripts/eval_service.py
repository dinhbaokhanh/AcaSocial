"""Đánh giá app.tagger trên test_external, bản có dấu và bản bỏ dấu.

Cần chạy `python -m app.build_prototypes` trước.
    python ai-lab/scripts/eval_service.py
"""
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))  # services/ai-service, để import app.*
from sentence_transformers import SentenceTransformer

from app.config import MODEL_NAME
from app.tagger import PrototypeTagger
from common import load_split, strip_accents
from evaluate import SUMMARY_HEADER, evaluate, summary_row


def main():
    tagger = PrototypeTagger.load(SentenceTransformer(MODEL_NAME))
    rows = load_split("test_external")
    variants = {
        "có dấu": rows,
        "không dấu": [{**r, "title": strip_accents(r["title"]), "content": strip_accents(r["content"])} for r in rows],
    }
    print(SUMMARY_HEADER)
    for name, variant in variants.items():
        results = [tagger.suggest(r["title"], r["content"]) for r in variant]
        preds = [[s.slug for s in res] for res in results]
        sources = Counter(res[0].source if res else "[]" for res in results)
        print(summary_row(f"service / {name}", evaluate([r["tags"] for r in variant], preds, tagger.tags)),
              "  nguồn:", dict(sources))


if __name__ == "__main__":
    main()
