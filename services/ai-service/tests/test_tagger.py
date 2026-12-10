import unittest

import numpy as np

from app.tagger import NONE, PrototypeTagger, load_taxonomy


class FlatEncoder:
    """Mọi văn bản cùng một vector: embedding không phân biệt được tag nào."""

    def encode(self, texts, **kwargs):
        return np.ones((len(texts), 4)) / 2


class TaggerTests(unittest.TestCase):
    def setUp(self):
        tags = load_taxonomy()
        slugs = sorted(tags) + [NONE]
        prototypes = np.tile(np.ones(4) / 2, (len(slugs), 1))
        prototypes[slugs.index(NONE)] *= 0.99  # mọi tag cosine 1.0, _none thấp hơn chút
        self.tagger = PrototypeTagger(FlatEncoder(), prototypes, slugs, tags, keyword_bonus=0.03)

    def test_accented_keyword_breaks_tie(self):
        res = self.tagger.analyze("Làm sao để có điểm thi nhập môn cnpm cao",
                                  "Mình thấy phần tạo sequence diagram khó quá, mn có tip gì để hạn chế mất điểm")
        self.assertEqual([t.slug for t in res.tags], ["ve-uml"])
        self.assertEqual(res.tags[0].source, "keyword")

    def test_score_stays_cosine(self):
        res = self.tagger.analyze("", "Mình chưa hiểu biểu đồ tuần tự vẽ thế nào")
        self.assertEqual(res.tags[0].score, 1.0)


if __name__ == "__main__":
    unittest.main()
