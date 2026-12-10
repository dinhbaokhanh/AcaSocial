"""So sánh các phương pháp từ file dự đoán trong ai-lab/outputs.

Chạy baseline_keyword.py, baseline_tfidf.py, embedding.py trước.
    python ai-lab/scripts/compare.py
    python ai-lab/scripts/compare.py dev
"""
import json
import sys

from common import OUTPUT_DIR, load_taxonomy
from evaluate import SUMMARY_HEADER, evaluate, summary_row


def main():
    tags = load_taxonomy()
    splits = sys.argv[1:] or ["test_external", "test"]
    for split in splits:
        rows = []
        for path in OUTPUT_DIR.glob(f"*_{split}.jsonl"):
            method = path.stem[: -len(split) - 1]
            preds = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
            m = evaluate([p["gold"] for p in preds], [p["pred"] for p in preds], tags)
            rows.append((m["course"]["exact_match"], method.replace("emb-multilingual-", ""), m))
        print(f"== {split} ({rows[0][2]['n'] if rows else 0} bài), sắp theo đúng môn")
        print(SUMMARY_HEADER)
        for _, name, m in sorted(rows, key=lambda r: -r[0]):
            print(summary_row(name, m))
        print()


if __name__ == "__main__":
    main()
