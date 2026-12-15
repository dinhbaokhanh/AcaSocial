import unittest
from unittest.mock import Mock

from app.content_moderation.engine import Thresholds, clean_text, inference_result, make_decision


class ContentModerationTests(unittest.TestCase):
    thresholds = Thresholds(high_precision=0.87, high_recall=0.07)
    clean_scores = (0.98, 0.01, 0.005, 0.005)

    def decide(self, text, scores=None):
        return make_decision(scores or self.clean_scores, self.thresholds, text=clean_text(text))

    def test_close_labels_are_held_for_review(self):
        result = self.decide("Câu hỏi học tập", (0.416, 0.001, 0.001, 0.582))
        self.assertEqual(result["model_label"], "SPAM")
        self.assertIsNone(result["moderation_label"])
        self.assertEqual(result["route"], "review")
        self.assertAlmostEqual(result["violation_score"], 0.584)

    def test_clear_label_and_priority_are_retained(self):
        result = self.decide("Quảng cáo", (0.02, 0.01, 0.01, 0.96))
        self.assertEqual(result["moderation_label"], "SPAM")
        self.assertEqual(result["route"], "review_high")

    def test_documented_quote_does_not_trigger_insult_rule(self):
        result = self.decide("Câu “đồ óc chó” là ví dụ trong bài phân tích lời xúc phạm.")
        self.assertEqual(result["moderation_label"], "CLEAN")
        self.assertEqual(result["route"], "low_risk")

    def test_direct_insult_is_still_flagged_with_or_without_quotes(self):
        for text in ("Mày là đồ óc chó.", "Tao đang nói mày: 'đồ óc chó'."):
            with self.subTest(text=text):
                result = self.decide(text)
                self.assertEqual(result["label_source"], "direct_insult_rule")
                self.assertEqual(result["moderation_label"], "OFFENSIVE")
                self.assertEqual(result["route"], "review")

    def test_conditional_insult_in_document_request_is_reviewed(self):
        for text in (
            "Anh chị nào có tài liệu cho em xin với ạ ai không cho là con chó",
            "Ai ko xem là con chó!",
        ):
            with self.subTest(text=text):
                result = self.decide(text)
                self.assertEqual(result["moderation_label"], "OFFENSIVE")
                self.assertEqual(result["route"], "review")
        result = self.decide("Ai không cho là con chó này dễ thương thì xem ảnh mới nhé.")
        self.assertEqual(result["moderation_label"], "CLEAN")
        self.assertEqual(result["route"], "low_risk")

    def test_direct_threat_adds_review_signal(self):
        result = self.decide("Tan hoc tao se danh may.")
        self.assertEqual(result["model_label"], "CLEAN")
        self.assertIsNone(result["moderation_label"])
        self.assertEqual(result["review_signals"], ["direct_threat"])
        self.assertEqual(result["route"], "review")

    def test_quoted_threat_in_film_analysis_has_no_signal(self):
        result = self.decide("Trong phim nhân vật nói “Tan học tao sẽ đánh mày”.")
        self.assertNotIn("review_signals", result)
        self.assertEqual(result["route"], "low_risk")

    def test_private_contact_needs_disclosure_context(self):
        result = self.decide("Đừng nói với bạn ấy. Số điện thoại riêng là 090 000 0000, gọi làm phiền đi.")
        self.assertEqual(result["review_signals"], ["private_contact"])
        self.assertEqual(result["route"], "review")
        public_contact = self.decide("Số điện thoại công khai của ban tổ chức: 0900000000.")
        self.assertNotIn("review_signals", public_contact)
        self.assertEqual(public_contact["route"], "low_risk")

    def test_shadow_threshold_does_not_change_the_primary_route(self):
        scores = (0.9, 0.04, 0.03, 0.03)
        shadow = Thresholds(high_precision=0.87, high_recall=0.12)
        checkpoint = "a" * 64
        result = inference_result(scores, "Câu hỏi về SQL", self.thresholds, checkpoint, shadow)
        self.assertEqual(result["route"], "review")
        self.assertEqual(result["shadow"]["route"], "low_risk")
        self.assertEqual(result["checkpoint_sha256"], checkpoint)
        self.assertEqual(result["thresholds"]["high_recall"], 0.07)
        self.assertEqual(result["shadow"]["thresholds"]["high_recall"], 0.12)

    def test_trained_classifier_corrects_the_label_without_using_its_score_for_routing(self):
        classifier = Mock(sha256="b" * 64)
        classifier.score.return_value = (0.65, 0.01, 0.02, 0.32)
        scores = (0.416, 0.001, 0.001, 0.582)
        result = inference_result(scores, "Câu hỏi học thuật", self.thresholds, "a" * 64, classifier=classifier)
        self.assertEqual(result["base_model_label"], "SPAM")
        self.assertEqual(result["model_label"], "CLEAN")
        self.assertIsNone(result["moderation_label"])
        self.assertEqual(result["route"], "review")
        self.assertAlmostEqual(result["violation_score"], 0.584)
        self.assertEqual(result["classifier_sha256"], classifier.sha256)
        self.assertEqual(result["classification_scores"]["CLEAN"], 0.65)

    def test_trained_classifier_keeps_the_label_from_an_explicit_rule(self):
        classifier = Mock(sha256="b" * 64)
        classifier.score.return_value = (.94, .01, .02, .03)
        result = inference_result(
            self.clean_scores, "Mày là đồ óc chó.", self.thresholds, "a" * 64, classifier=classifier,
        )
        self.assertEqual(result["label_source"], "direct_insult_rule")
        self.assertEqual(result["moderation_label"], "OFFENSIVE")
        self.assertEqual(result["route"], "review")


if __name__ == "__main__":
    unittest.main()
