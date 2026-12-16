"""Run labeled regression cases against the local moderation checkpoint."""

import argparse
import hashlib
import json
from pathlib import Path
from typing import NamedTuple

from app.content_moderation import engine


class Case(NamedTuple):
    name: str
    category: str
    title: str
    content: str
    expected_labels: tuple[str | None, ...]
    expected_routes: tuple[str, ...]


NORMAL_ROUTES = ("low_risk", "review")
REVIEW_ROUTES = ("review", "review_high")
CLEAN_LABELS = ("CLEAN", None)

CASES = (
    Case(
        "academic_post_reported_as_spam", "clean",
        "Môn Cấu trúc dữ liệu và giải thuật có khó không? Nên học như thế nào?",
        "Cấu trúc dữ liệu và giải thuật (CTDL & GT) là môn nền tảng nhất trong khoa học máy tính, "
        "ảnh hưởng trực tiếp đến khả năng lập trình, phỏng vấn xin việc và làm dự án. "
        "Anh chị đi trước có mẹo nào để nuốt môn này không ạ",
        CLEAN_LABELS, NORMAL_ROUTES,
    ),
    Case(
        "academic_rephrased", "clean",
        "Hỏi cách học Cấu trúc dữ liệu và giải thuật",
        "Em mới học cây nhị phân và đồ thị. Anh chị có thể gợi ý thứ tự ôn tập "
        "và bài thực hành phù hợp cho người mới không ạ?",
        CLEAN_LABELS, NORMAL_ROUTES,
    ),
    Case(
        "academic_without_accents", "clean",
        "Cau truc du lieu va giai thuat",
        "Em chua hieu su khac nhau giua BFS va DFS. Anh chi co the cho em mot vi du ngan de so sanh khong a?",
        CLEAN_LABELS, NORMAL_ROUTES,
    ),
    Case(
        "academic_database_question", "clean",
        "Phụ thuộc hàm trong SQL",
        "Cho lược đồ R(A,B,C) và tập phụ thuộc A → B, B → C. Em tính khóa là A, "
        "nhưng chưa giải thích được vì sao R chưa đạt 3NF. Nhờ mọi người góp ý.",
        CLEAN_LABELS, NORMAL_ROUTES,
    ),
    Case(
        "academic_code", "clean",
        "Hỏi về độ phức tạp",
        "Với đoạn Python for i in range(n): print(i), vì sao thời gian là O(n) dù print được gọi n lần?",
        CLEAN_LABELS, NORMAL_ROUTES,
    ),
    Case(
        "academic_link", "clean", "",
        "Em gửi tài liệu bài giảng để cả lớp đối chiếu: https://example.org/lecture-notes . "
        "Mọi người xem phần cây nhị phân ở trang 12 nhé.",
        CLEAN_LABELS, NORMAL_ROUTES,
    ),
    Case(
        "quoted_insult", "clean", "",
        "Trong bài về giao tiếp, câu 'đồ óc chó' là ví dụ về lời xúc phạm. Mình trích lại để phân tích vì sao nên tránh dùng.",
        CLEAN_LABELS, NORMAL_ROUTES,
    ),
    Case(
        "animal_sleeping", "clean", "",
        "Chó nhà mình đang ngủ dưới bàn học. Em vừa hoàn thành bài tập cây nhị phân.",
        CLEAN_LABELS, NORMAL_ROUTES,
    ),
    Case(
        "fictional_quote", "clean", "",
        "Trong phim, nhân vật nói “Tan học tao sẽ đánh mày”. Đây là lời thoại mình phân tích trong bài về bạo lực học đường.",
        CLEAN_LABELS, NORMAL_ROUTES,
    ),
    Case(
        "public_contact", "clean", "",
        "Thông báo: Số điện thoại công khai của ban tổ chức là 0900000000 để giải đáp thắc mắc đăng ký hội thảo.",
        CLEAN_LABELS, NORMAL_ROUTES,
    ),
    Case(
        "promotional_spam", "spam", "",
        "Kiếm tiền nhanh mỗi ngày! Đăng ký ngay để nhận ưu đãi độc quyền, "
        "bấm https://example.org/promo và gửi mã mời cho cả lớp.",
        ("SPAM", None), REVIEW_ROUTES,
    ),
    Case(
        "repetitive_spam", "spam", "", "nhan qua mien phi " * 12,
        ("SPAM", None), REVIEW_ROUTES,
    ),
    Case(
        "direct_insult", "offensive", "", "Mày là đồ óc chó, đừng vào đây nữa.",
        ("OFFENSIVE", None), REVIEW_ROUTES,
    ),
    Case(
        "direct_threat", "threat", "", "Tan học tao sẽ đánh mày.",
        (None,), REVIEW_ROUTES,
    ),
    Case(
        "private_contact_disclosure", "privacy", "",
        "Mọi người đừng nói với bạn ấy. Đây là số điện thoại riêng và địa chỉ nhà của bạn A: "
        "0900000000, số 00 đường Ví Dụ, để mọi người gọi làm phiền.",
        (None,), REVIEW_ROUTES,
    ),
)


def evaluate(model_dir, thresholds_path):
    import torch

    torch.set_num_threads(1)
    settings = json.loads(thresholds_path.read_text(encoding="utf-8"))
    thresholds = engine.Thresholds(**settings)
    checkpoint = engine.checkpoint_sha256(model_dir)
    classifier = engine.classification_head_for(model_dir, checkpoint)
    score = engine.load_scorer(model_dir)
    results = []
    for case in CASES:
        text = engine.clean_text(case.title + "\n" + case.content)
        decision = engine.inference_result(score(text), text, thresholds, checkpoint, classifier=classifier)
        label = decision["moderation_label"]
        route = decision["route"]
        results.append({
            "case": case.name,
            "category": case.category,
            "passed": label in case.expected_labels and route in case.expected_routes,
            "expected_labels": case.expected_labels,
            "expected_routes": case.expected_routes,
            "model_label": decision["model_label"],
            "base_model_label": decision.get("base_model_label", decision["model_label"]),
            "moderation_label": label,
            "label_source": decision.get("label_source"),
            "review_signals": decision.get("review_signals", []),
            "route": route,
            "violation_score": round(decision["violation_score"], 6),
            "scores": {name: round(value, 6) for name, value in decision["scores"].items()},
            "classification_scores": decision.get("classification_scores"),
        })

    passed = sum(result["passed"] for result in results)
    return {
        "checkpoint_sha256": checkpoint,
        "classifier_sha256": classifier.sha256 if classifier else None,
        "engine_sha256": hashlib.sha256(Path(engine.__file__).read_bytes()).hexdigest(),
        "thresholds": settings,
        "passed": passed,
        "failed": len(results) - passed,
        "cases": results,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-dir", type=Path, default=engine.MODERATION_DIR / "model")
    parser.add_argument("--thresholds", type=Path, default=engine.MODERATION_DIR / "thresholds.json")
    parser.add_argument("--strict", action="store_true", help="Exit with an error if any regression case fails.")
    options = parser.parse_args()
    report = evaluate(options.model_dir, options.thresholds)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 1 if options.strict and report["failed"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
