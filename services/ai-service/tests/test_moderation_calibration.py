import unittest
from importlib import import_module
from math import nextafter, inf
from pathlib import Path
from tempfile import TemporaryDirectory

from app.content_moderation.engine import Thresholds

calibration = import_module("ai-lab.scripts.calibrate_moderation")
ScoredSample = calibration.ScoredSample


class ModerationCalibrationTests(unittest.TestCase):
    baseline = Thresholds(high_precision=0.87, high_recall=0.07)
    validation = [
        ScoredSample("CLEAN", 0.08, False),
        ScoredSample("CLEAN", 0.12, False),
        ScoredSample("SPAM", 0.10, False),
        ScoredSample("THREAT", 0.02, True),
    ]

    def test_picks_threshold_without_losing_rule_based_review(self):
        report = calibration.compare({"validation": self.validation, "test": [
            ScoredSample("CLEAN", 0.075, False),
            ScoredSample("THREAT", 0.03, True),
        ]}, self.baseline)
        self.assertEqual(report["candidate_thresholds"]["high_recall"], nextafter(0.08, inf))
        self.assertEqual(report["test"]["candidate"]["false_positives"], 0)
        self.assertEqual(report["test"]["candidate"]["true_positives"], 1)
        self.assertTrue(report["candidate_for_shadow"])

    def test_holdout_loss_disqualifies_candidate(self):
        report = calibration.compare({"validation": self.validation, "test": [
            ScoredSample("CLEAN", 0.075, False),
            ScoredSample("PRIVACY", 0.08, False),
        ]}, self.baseline)
        self.assertEqual(report["candidate_thresholds"]["high_recall"], nextafter(0.08, inf))
        self.assertEqual(report["test"]["candidate"]["false_negatives"], 1)
        self.assertFalse(report["candidate_for_shadow"])

    def test_threshold_preserves_violation_with_same_score(self):
        candidate = calibration.choose_threshold([
            ScoredSample("CLEAN", 0.08, False),
            ScoredSample("OFFENSIVE", 0.08, False),
        ], self.baseline)
        self.assertEqual(candidate, self.baseline)

    def test_rejects_same_post_across_splits_after_normalizing(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "samples.csv"
            path.write_text(
                "split,label,title,content\n"
                "validation,CLEAN,SQL,Em hỏi về khóa chính.\n"
                "test,CLEAN,SQL,Em hoi ve khoa chinh!\n",
                encoding="utf-8",
            )
            with self.assertRaisesRegex(ValueError, "giữa validation và test"):
                calibration.read_samples(path)

    def test_rejects_explicit_group_across_splits(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "samples.csv"
            path.write_text(
                "split,label,title,content,group\n"
                "validation,CLEAN,SQL,Em hỏi về khóa chính.,bai-sql\n"
                "test,CLEAN,Cơ sở dữ liệu,Em chưa hiểu ý nghĩa của khóa.,bai-sql\n",
                encoding="utf-8",
            )
            with self.assertRaisesRegex(ValueError, "giữa validation và test"):
                calibration.read_samples(path)


if __name__ == "__main__":
    unittest.main()
