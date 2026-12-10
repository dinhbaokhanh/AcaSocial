"""Tiện ích dùng chung: đọc taxonomy/dữ liệu, chuẩn hóa văn bản tiếng Việt, hậu xử lý nhãn."""
import json
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]  # services/ai-service
TAXONOMY_PATH = ROOT / "taxonomy.json"
DATA_DIR = ROOT / "ai-lab" / "data"
OUTPUT_DIR = ROOT / "ai-lab" / "outputs"
MAX_TAGS = 3

TEENCODE = {
    "ko": "khong", "k": "khong", "mk": "minh", "mn": "moi nguoi", "dc": "duoc",
    "j": "gi", "vs": "voi", "r": "roi", "v": "vay", "z": "vay", "bn": "bao nhieu",
    "ntn": "nhu the nao", "lm": "lam", "trc": "truoc", "sv": "sinh vien", "cty": "cong ty",
}
_TEENCODE_RE = re.compile(r"\b(" + "|".join(TEENCODE) + r")\b")


def eval_splits():
    """Các tập được báo cáo: dev, test, và test_external nếu có."""
    extra = ["test_external"] if (DATA_DIR / "test_external.jsonl").exists() else []
    return ["dev", "test"] + extra


def load_taxonomy():
    tags = json.loads(TAXONOMY_PATH.read_text(encoding="utf-8"))["tags"]
    return {t["slug"]: t for t in tags}


def load_split(name):
    path = DATA_DIR / f"{name}.jsonl"
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def strip_accents(text):
    text = text.replace("đ", "d").replace("Đ", "D")
    return "".join(c for c in unicodedata.normalize("NFD", text) if unicodedata.category(c) != "Mn")


def normalize(text):
    """Chữ thường, bỏ dấu, mở rộng teencode phổ biến."""
    text = strip_accents(text.lower())
    return _TEENCODE_RE.sub(lambda m: TEENCODE[m.group(1)], text)


# Kiểu bỏ dấu cũ -> mới ("khoá" -> "khóa", "thuỷ" -> "thủy").
_TONE_CANON = {old: new for olds, news in (("oá oà oả oã oạ oé oè oẻ oẽ oẹ uý uỳ uỷ uỹ uỵ",
                                             "óa òa ỏa õa ọa óe òe ỏe õe ọe úy ùy ủy ũy ụy"),)
               for old, new in zip(olds.split(), news.split())}


def has_accents(text):
    return strip_accents(text) != text


def canonical_accented(text):
    """Chữ thường, NFC, thống nhất kiểu đặt dấu, mở rộng teencode, giữ dấu."""
    text = unicodedata.normalize("NFC", expand_teencode(text))
    for old, new in _TONE_CANON.items():
        text = text.replace(old, new)
    return text


def expand_teencode(text):
    """Chữ thường, mở rộng teencode, giữ dấu."""
    return _TEENCODE_RE.sub(lambda m: TEENCODE[m.group(1)], text.lower().replace("đc", "dc"))


def post_text(row):
    return normalize(row["title"] + " . " + row["content"])


def finalize_tags(scored, tags):
    """scored: list[(slug, score)]. Bỏ nhãn môn nếu đã có tag con của môn đó, giữ tối đa MAX_TAGS."""
    ranked = [s for s, _ in sorted(scored, key=lambda x: -x[1])]
    chosen_parents = {tags[s]["parent"] for s in ranked if tags[s]["parent"]}
    ranked = [s for s in ranked if s not in chosen_parents]
    return ranked[:MAX_TAGS]


def write_predictions(rows, preds, name):
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    path = OUTPUT_DIR / f"{name}.jsonl"
    path.write_text(
        "".join(json.dumps({"id": r["id"], "gold": r["tags"], "pred": p}, ensure_ascii=False) + "\n"
                for r, p in zip(rows, preds)),
        encoding="utf-8",
    )
    return path
