"""Chạy thử app.tagger trên câu tự nhập.

    python ai-lab/scripts/try_tag.py "Deadlock xảy ra khi nào vậy mọi người?"
    python ai-lab/scripts/try_tag.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))  # services/ai-service, để import app.*
from sentence_transformers import SentenceTransformer

from app.config import MODEL_NAME
from app.tagger import ACCENTED_MIN_RATIO, NONE, PrototypeTagger, post_doc
from app.text import accent_ratio


def explain(tagger: PrototypeTagger, text: str):
    suggestions = tagger.suggest("", text)
    sims = tagger.embed([post_doc("", text)])[0] @ tagger.prototypes.T
    ranked = sorted(zip(tagger.slugs, map(float, sims)), key=lambda x: -x[1])[:5]
    ratio = accent_ratio(text)
    accented = ratio >= ACCENTED_MIN_RATIO

    print(f"\nGợi ý: {', '.join(s.slug for s in suggestions) or '(không có tag — coi là lạc đề)'}")
    for s in suggestions:
        print(f"  - {s.slug:<24} {tagger.tags[s.slug]['name']:<32} điểm {s.score:.4f}  nguồn {s.source}")
    print(f"Tỉ lệ chữ có dấu: {ratio:.2f} -> {'bài có dấu, dùng embedding' if accented else 'bài không dấu, so khớp từ khóa trước'}")
    if not accented:
        hits = tagger.keywords.scores(text, accented=False)
        print(f"Từ khóa khớp: {hits or 'không có'}")
    print("Top 5 độ tương đồng embedding:")
    for slug, score in ranked:
        print(f"  {score:.4f}  {'_none (lạc đề)' if slug == NONE else slug}")


def main():
    print("Đang nạp model...")
    tagger = PrototypeTagger.load(SentenceTransformer(MODEL_NAME))
    if len(sys.argv) > 1:
        explain(tagger, " ".join(sys.argv[1:]))
        return
    while text := input("\nNhập bài viết (Enter trống để thoát): ").strip():
        explain(tagger, text)


if __name__ == "__main__":
    main()
