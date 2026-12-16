"""Gợi ý tag cho bài đăng bằng embedding và prototype của từng tag, kèm so khớp từ khóa.

Prototype được tính bằng `python -m app.build_prototypes`, lưu ở model/prototypes.npz.
"""
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from app.config import (TAG_KEYWORD_BONUS, TAG_MAX_RELATED, TAG_MIN_CONTENT_WORDS, TAG_MIN_SIMILARITY,
                        TAG_RELATED_MAX_GAP)
from app.keywords import KeywordMatcher
from app.text import accent_ratio, expand_teencode

SERVICE_ROOT = Path(__file__).resolve().parents[1]
TAXONOMY_PATH = SERVICE_ROOT / "taxonomy.json"
PROTOTYPES_PATH = SERVICE_ROOT / "model" / "prototypes.npz"
MAX_TAGS = 3
ACCENTED_MIN_RATIO = 0.05
NONE = "_none"
NONE_DOC = ("Đời sống sinh viên không liên quan môn chuyên ngành: ăn uống, phòng trọ, ký túc xá, gửi xe, "
            "thủ tục, học bổng, lịch thi, môn đại cương, tiếng Anh, thể thao, câu lạc bộ, du lịch, mua bán đồ cũ.")


def tag_doc(tag: dict) -> str:
    return expand_teencode(f"{tag['name']}. {tag['description']} Từ khóa: {', '.join(tag['keywords'])}")


def post_doc(title: str, content: str) -> str:
    return expand_teencode(f"{title}. {content}" if title else content)


def load_taxonomy(path: Path = TAXONOMY_PATH) -> dict:
    return {t["slug"]: t for t in json.loads(path.read_text(encoding="utf-8"))["tags"]}


@dataclass
class TagSuggestion:
    slug: str
    score: float
    source: str


@dataclass
class TagAnalysis:
    status: str  # ok | low_confidence | off_topic
    tags: list[TagSuggestion]
    related: list[TagSuggestion]


class PrototypeTagger:
    def __init__(self, encoder, prototypes: np.ndarray, slugs: list[str], tags: dict, prefix: str = "query: ",
                 min_similarity: float = TAG_MIN_SIMILARITY, related_max_gap: float = TAG_RELATED_MAX_GAP,
                 max_related: int = TAG_MAX_RELATED, keyword_bonus: float = TAG_KEYWORD_BONUS,
                 min_content_words: int = TAG_MIN_CONTENT_WORDS):
        self.encoder = encoder
        self.prototypes = prototypes
        self.slugs = slugs
        self.tags = tags
        self.prefix = prefix
        self.keywords = KeywordMatcher(tags)
        self.min_similarity = min_similarity
        self.related_max_gap = related_max_gap
        self.max_related = max_related
        self.keyword_bonus = keyword_bonus
        self.min_content_words = min_content_words

    @classmethod
    def load(cls, encoder, path: Path = PROTOTYPES_PATH):
        data = np.load(path, allow_pickle=False)
        return cls(encoder, data["prototypes"], [str(s) for s in data["slugs"]], load_taxonomy())

    def embed(self, texts: list[str]) -> np.ndarray:
        return self.encoder.encode([self.prefix + t for t in texts], normalize_embeddings=True, batch_size=32)

    def suggest(self, title: str, content: str) -> list[TagSuggestion]:
        return self.analyze(title, content).tags

    def analyze(self, title: str, content: str) -> TagAnalysis:
        raw = f"{title}. {content}" if title else content
        # Khớp keyword là trả tag luôn (nhánh không dấu bỏ qua ngưỡng cosine), nên bài chỉ lặp keyword
        # phải bị chặn ở đây. Bài thật trong ai-lab/data còn ít nhất 6 từ ngoài keyword.
        if self.keywords.content_words(raw) < self.min_content_words:
            return TagAnalysis("low_confidence", [], [])

        sims = self.embed([post_doc(title, content)])[0] @ self.prototypes.T
        sim_of = {slug: float(s) for slug, s in zip(self.slugs, sims)}

        course_hits = self.keywords.course_scores(raw)
        for slug, tag in self.tags.items():
            if tag.get("parent") in course_hits and sim_of[slug] >= max(self.min_similarity, sim_of[NONE]):
                if sim_of[slug] > sim_of[tag["parent"]]:
                    course_hits[slug] = 1
        accented = accent_ratio(raw) >= ACCENTED_MIN_RATIO
        keyword_hits = {} if accented else self.keywords.scores(raw, accented=False)
        keyword_hits = {**course_hits, **keyword_hits}
        boosted = set(self.keywords.scores(raw, accented=True)) if accented and self.keyword_bonus else set()
        boosted -= {self.tags[s]["parent"] for s in boosted}  # ưu tiên topic con hơn môn
        rank_of = {s: v + (self.keyword_bonus if s in boosted else 0.0) for s, v in sim_of.items()}
        make = lambda s: TagSuggestion(s, round(sim_of[s], 4),
                                       "keyword" if s in keyword_hits or s in boosted else "embedding")

        if keyword_hits:
            ranked = sorted(keyword_hits, key=lambda s: (-keyword_hits[s], -sim_of[s]))
            parents = {self.tags[s]["parent"] for s in ranked if self.tags[s]["parent"]}
            return TagAnalysis("ok", [make(s) for s in ranked if s not in parents][:MAX_TAGS], [])

        by_embedding = [s for s in sorted(rank_of, key=lambda s: -rank_of[s]) if s != NONE]
        best = by_embedding[0]
        if rank_of[best] < self.min_similarity:
            return TagAnalysis("low_confidence", [], [])
        if rank_of[NONE] > rank_of[best]:
            return TagAnalysis("off_topic", [], [])

        floor = max(self.min_similarity, rank_of[NONE], rank_of[best] - self.related_max_gap)
        related = [s for s in by_embedding[1:] if rank_of[s] >= floor and s != self.tags[best]["parent"]]
        return TagAnalysis("ok", [make(best)], [make(s) for s in related][:self.max_related])
