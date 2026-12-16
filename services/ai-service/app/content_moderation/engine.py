import argparse
import csv
import logging
import os
import re
import sqlite3
import unicodedata
from contextlib import asynccontextmanager, closing, contextmanager
from dataclasses import asdict, dataclass
from functools import lru_cache
from hashlib import file_digest
from io import StringIO
from json import dumps, loads
from math import isfinite
from pathlib import Path, PurePosixPath
from shutil import copy2, copyfileobj
from tempfile import TemporaryDirectory
from threading import Event, Thread
from time import perf_counter, time
from typing import Literal
from uuid import uuid4
from zipfile import ZIP_DEFLATED, ZipFile


LABELS = ("CLEAN", "OFFENSIVE", "HATE", "SPAM")
MODERATION_DIR = Path(__file__).resolve().parent
REQUIRED_MODEL_FILES = (
    "config.json", "model.safetensors", "tokenizer.json", "tokenizer_config.json", "prompt_config.json",
)
OPTIONAL_MODEL_FILES = ("generation_config.json", "special_tokens_map.json", "added_tokens.json")
REVIEW_ROUTES = ("review_high", "review")
LEASE_SECONDS = 300
URL_PATTERN = re.compile(r"(?i)\b(?:https?://|www\.)[\w.!~*();:@&=+$/?%#\[\]-]+")
URL_TRAILING_PUNCTUATION = ".,!?;:)]"
DIRECT_INSULT_PATTERN = re.compile(
    r"\b(?:"
    r"do[\W_]+(?:ngu[\W_]+)?oc[\W_]+cho"
    r"|may[\W_]+ngu[\W_]+nhu[\W_]+cho"
    r"|dmm?[\W_]+oc[\W_]+cho"
    r"|(?:du[\W_]*ma[\W_]*may|dit[\W_]*me[\W_]*may)[\W_]+an[\W_]+cut"
    r"|ai[\W_]+(?:khong|ko)[\W_]+(?:cho|xem)[\W_]+(?:thi[\W_]+)?la[\W_]+con[\W_]+cho(?=\s*(?:[.!?,;:]|$))"
    r")\b"
)
# Preserve accents here so that an animal described as sleeping (ngủ) stays distinct.
TARGETED_DOG_INSULT_PATTERN = re.compile(
    r"\b(?:mày|may|bạn|ban|"
    r"(?:tk|thg|thằng|thang|đứa|dua)[\W_]+(?:đấy|day|đó|do|này|nay|kia|ấy|ay))"
    r"[\W_]+(?:(?:đúng|dung)[\W_]+)?(?:là|la)[\W_]+con[\W_]+(?:chó|cho)[\W_]+ngu\b",
    re.IGNORECASE,
)
QUOTE_PATTERN = re.compile(r"""“[^”]*”|‘[^’]*’|"[^"]*"|'[^']*'""")
QUOTE_CONTEXT_PATTERN = re.compile(
    r"\b(?:trich (?:dan|lai)|la vi du|loi thoai|trong (?:phim|truyen)|phan tich|giai thich)\b"
)
DIRECT_THREAT_PATTERN = re.compile(
    r"\b(?:tao|tau) (?:se |sap |nhat dinh se )(?:danh|dap|dam|giet) (?:may|mi)\b"
)
PRIVATE_CONTACT_PATTERN = re.compile(r"\b(?:so dien thoai rieng|dia chi nha)\b")
DISCLOSURE_CONTEXT_PATTERN = re.compile(r"\b(?:dung noi voi|chua dong y|goi lam phien)\b")
PHONE_PATTERN = re.compile(r"(?<!\w)(?:\+?84|0)(?:[ .()-]*\d){9}(?!\w)")
LOGGER = logging.getLogger(__name__)


def replace_url(match):
    url = match.group()
    suffix_start = len(url.rstrip(URL_TRAILING_PUNCTUATION))
    return "<URL>" + url[suffix_start:]


def clean_text(text: str) -> str:
    text = text.replace("\u200b", "").replace("\ufeff", "")
    text = unicodedata.normalize("NFC", text)
    text = URL_PATTERN.sub(replace_url, text)
    text = re.sub(r"(?<![\w@])@\w+", "<USER>", text)
    text = re.sub(r"\s+", " ", text).strip()
    return unicodedata.normalize("NFC", text)


def fold_accents(text: str) -> str:
    return "".join(
        char for char in unicodedata.normalize("NFD", text.casefold().replace("đ", "d"))
        if unicodedata.category(char) != "Mn"
    )


def without_discussed_quotes(text: str) -> str:
    def replace_quote(match):
        before = text[max(0, match.start() - 80):match.start()]
        after = text[match.end():match.end() + 80]
        if QUOTE_CONTEXT_PATTERN.search(fold_accents(before + " " + after)):
            return " "
        return match.group()

    return QUOTE_PATTERN.sub(replace_quote, text)


def contains_direct_insult(text: str) -> bool:
    return bool(
        TARGETED_DOG_INSULT_PATTERN.search(unicodedata.normalize("NFC", text))
        or DIRECT_INSULT_PATTERN.search(fold_accents(text))
    )


def detect_review_signals(text: str) -> list[str]:
    folded = fold_accents(text)
    signals = []
    if DIRECT_THREAT_PATTERN.search(folded):
        signals.append("direct_threat")
    if PRIVATE_CONTACT_PATTERN.search(folded) and DISCLOSURE_CONTEXT_PATTERN.search(folded) and PHONE_PATTERN.search(text):
        signals.append("private_contact")
    return signals


def contains_repetitive_filler(text: str) -> bool:
    text = re.sub(r"<(?:USER|URL)>", " ", text, flags=re.IGNORECASE)
    words = re.findall(r"[^\W_]+", unicodedata.normalize("NFC", text).casefold())
    compact = "".join(words)
    if len(compact) < 56 or any(char.isdecimal() for char in compact):
        return False

    # Match repeated phrases of up to eight words, including adjacent copies without spaces.
    for start in range(min(len(words), 8)):
        for end in range(start + 2, min(start + 8, len(words)) + 1):
            phrase = "".join(words[start:end])
            if len(phrase) < 8:
                continue
            count = compact.count(phrase)
            if count >= 7 and 100 * count * len(phrase) >= 95 * len(compact):
                return True
    return False


@dataclass(frozen=True)
class Thresholds:
    high_precision: float | None
    high_recall: float | None
    min_label_margin: float = 0.20

    def __post_init__(self):
        for value in (self.high_precision, self.high_recall):
            if value is not None and (
                type(value) not in (int, float) or not isfinite(value) or not 0 <= value <= 1
            ):
                raise ValueError("Ngưỡng kiểm duyệt phải nằm trong khoảng 0 đến 1.")
        if (
            type(self.min_label_margin) not in (int, float)
            or not isfinite(self.min_label_margin)
            or not 0 <= self.min_label_margin <= 1
        ):
            raise ValueError("Khoảng cách điểm giữa hai nhãn phải nằm trong khoảng 0 đến 1.")
        if self.high_precision is not None and self.high_recall is not None:
            if self.high_precision < self.high_recall:
                raise ValueError("Ngưỡng ưu tiên Precision phải lớn hơn hoặc bằng ngưỡng ưu tiên Recall.")

    def route(self, score):
        if self.high_precision is not None and score >= self.high_precision:
            return "review_high"
        if self.high_recall is None or score >= self.high_recall:
            return "review"
        return "low_risk"


def label_for_review(label: str, route: str) -> str | None:
    return None if label == "CLEAN" and route != "low_risk" else label


LABEL_NOTES = {
    "CLEAN": "Mô hình nghiêng về nhãn hợp lệ.",
    "OFFENSIVE": "Mô hình nhận diện dấu hiệu xúc phạm hoặc công kích cá nhân.",
    "HATE": "Mô hình nhận diện dấu hiệu công kích dựa trên đặc điểm nhóm.",
    "SPAM": "Mô hình nhận diện dấu hiệu thư rác hoặc quảng cáo rác.",
    None: "Mô hình chưa xác định được một nhãn vi phạm cụ thể.",
}
RULE_NOTES = {
    "direct_insult_rule": "Quy tắc nhận diện được mẫu lời lẽ xúc phạm trực tiếp.",
    "repetition_rule": "Quy tắc phát hiện một cụm từ lặp lại chiếm phần lớn văn bản.",
}
SIGNAL_NOTES = {
    "direct_threat": "Phát hiện dấu hiệu đe dọa trực tiếp.",
    "private_contact": "Phát hiện dấu hiệu chia sẻ thông tin liên hệ riêng tư.",
}
ROUTE_NOTES = {
    "low_risk": "Điểm rủi ro dưới ngưỡng xem xét. Người duyệt có thể kiểm tra bài theo quy trình thông thường.",
    "review": "Bài viết cần được xem lại trong ngữ cảnh của cả tiêu đề và nội dung.",
    "review_high": "Điểm rủi ro đạt ngưỡng ưu tiên. Hãy kiểm tra bài này sớm trong hàng chờ.",
}


def moderation_notes(result):
    explanation = RULE_NOTES.get(result.get("label_source")) or LABEL_NOTES[result["moderation_label"]]
    signals = [SIGNAL_NOTES[signal] for signal in result.get("review_signals", ())]
    return [explanation, *signals, ROUTE_NOTES[result["route"]]]


def make_decision(probabilities, thresholds, *, text: str = ""):
    if (
        len(probabilities) != len(LABELS)
        or any(not isfinite(p) or not 0 <= p <= 1 for p in probabilities)
        or abs(sum(probabilities) - 1) > 1e-5
    ):
        raise ValueError("Phân phối xác suất của mô hình không hợp lệ.")
    scores = dict(zip(LABELS, probabilities, strict=True))
    violation_score = 1.0 - scores["CLEAN"]
    label = max(scores, key=scores.__getitem__)
    rule_text = without_discussed_quotes(text)
    result = {
        "label": label,
        "model_label": label,
        "scores": scores,
        "violation_score": violation_score,
        "route": thresholds.route(violation_score),
    }
    if label == "CLEAN":
        if contains_direct_insult(rule_text):
            result.update(label="OFFENSIVE", label_source="direct_insult_rule")
        elif contains_repetitive_filler(text):
            result.update(label="SPAM", label_source="repetition_rule")

    signals = detect_review_signals(rule_text)
    if signals:
        result["review_signals"] = signals
    runner_up = max(score for candidate, score in scores.items() if candidate != label)
    uncertain_label = label != "CLEAN" and scores[label] - runner_up < thresholds.min_label_margin
    if (result["label"] != label or signals or uncertain_label) and result["route"] == "low_risk":
        result["route"] = "review"
    result["moderation_label"] = None if uncertain_label else label_for_review(result["label"], result["route"])
    result["notes"] = moderation_notes(result)
    return result


def token_windows(offsets, budget):
    """Yield overlapping token ranges without splitting a character at either end."""
    start = 0
    overlap = min(64, budget // 4)
    while True:
        end = min(start + budget, len(offsets))
        while start < end < len(offsets) and offsets[end - 1][1] > offsets[end][0]:
            end -= 1
        if end == start < len(offsets):
            raise ValueError("Không thể chia văn bản trong giới hạn ngữ cảnh của checkpoint.")
        yield slice(start, end)
        if end == len(offsets):
            return
        next_start = max(start + 1, end - overlap)
        while next_start < end and offsets[next_start - 1][1] > offsets[next_start][0]:
            next_start += 1
        start = next_start


def load_scorer(model_dir, *, scan_long_text=True):
    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer

    prompt = loads((model_dir / "prompt_config.json").read_text(encoding="utf-8"))
    tokenizer = AutoTokenizer.from_pretrained(model_dir, local_files_only=True)
    model = AutoModelForCausalLM.from_pretrained(model_dir, local_files_only=True, use_safetensors=True)
    if (
        tuple(prompt["label_order"]) != LABELS
        or prompt["max_length"] != tokenizer.model_max_length
        or model.config.max_position_embeddings != prompt["max_length"]
        or model.config.vocab_size != len(tokenizer)
    ):
        raise ValueError("Cấu hình mô hình, prompt và tokenizer của Bước 5 không khớp.")
    for role in ("bos", "eos", "pad"):
        attribute = f"{role}_token_id"
        token_id = getattr(tokenizer, attribute)
        if token_id not in tokenizer.all_special_ids or token_id != getattr(model.config, attribute):
            raise ValueError(f"ID {attribute} không khớp.")
    label_ids = [prompt["label_token_ids"][label] for label in LABELS]
    if len(set(label_ids)) != len(LABELS):
        raise ValueError("ID của bốn nhãn phải khác nhau.")
    for label, token_id in zip(LABELS, label_ids, strict=True):
        if token_id in tokenizer.all_special_ids or tokenizer.encode(label, add_special_tokens=False) != [token_id]:
            raise ValueError(f"ID nhãn {label} không khớp tokenizer.")

    prefix = tokenizer.encode(prompt["prompt_start"], add_special_tokens=False)
    suffix = tokenizer.encode(prompt["prompt_end"], add_special_tokens=False)
    budget = prompt["max_length"] - len(prefix) - len(suffix) - 2
    if budget < 1 or not prefix or not suffix:
        raise ValueError("Khung prompt không vừa ngữ cảnh.")

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model.to(device).eval()
    candidates = torch.tensor(label_ids, device=device)

    @lru_cache(maxsize=256)
    @torch.inference_mode()
    def score(normalized_text):
        text = normalized_text
        for token in prompt["control_tokens"]:
            text = text.replace(token, "\uff1c" + token[1:-1] + "\uff1e")
        encoded = tokenizer(
            text, add_special_tokens=False, return_offsets_mapping=True, truncation=False, verbose=False,
        )
        body, offsets = encoded["input_ids"], encoded["offset_mapping"]
        worst = None
        for window in token_windows(offsets, budget):
            ids = torch.tensor([prefix + body[window] + suffix], device=device)
            logits = model(input_ids=ids, use_cache=False).logits[0, -1]
            scores = tuple(logits.index_select(0, candidates).float().softmax(dim=0).cpu().tolist())
            if not scan_long_text:
                return scores
            if worst is None or scores[0] < worst[0]:
                worst = scores
        return worst

    return score


def checkpoint_sha256(model_dir):
    with (model_dir / "model.safetensors").open("rb") as checkpoint:
        return file_digest(checkpoint, "sha256").hexdigest()


def classification_head_for(model_dir, checkpoint):
    if not (model_dir / "classification_head.json").is_file():
        return None
    from .classification_head import load_classification_head

    return load_classification_head(model_dir, checkpoint, LABELS)


@dataclass(frozen=True)
class ClaimedJob:
    id: str
    text: str
    lease: str


class JobStore:
    def __init__(self, path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connection() as connection:
            connection.execute("PRAGMA journal_mode=WAL")
            self.initialize(connection)

    @staticmethod
    def initialize(connection):
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS jobs (
                id TEXT PRIMARY KEY, text TEXT NOT NULL, status TEXT NOT NULL,
                created_at DOUBLE PRECISION NOT NULL, lease TEXT, lease_until DOUBLE PRECISION,
                result TEXT, route TEXT, review_label TEXT, reviewed_at DOUBLE PRECISION
            )
            """
        )
        connection.execute("CREATE INDEX IF NOT EXISTS jobs_status ON jobs(status, created_at)")

    @contextmanager
    def connection(self):
        with closing(sqlite3.connect(self.path, timeout=10)) as connection:
            connection.row_factory = sqlite3.Row
            with connection:
                yield connection

    def enqueue(self, text):
        job_id = uuid4().hex
        with self.connection() as connection:
            connection.execute(
                "INSERT INTO jobs (id, text, status, created_at) VALUES (?, ?, 'queued', ?)",
                (job_id, text, time()),
            )
        return job_id

    def claim(self):
        with self.connection() as connection:
            connection.execute("BEGIN IMMEDIATE")
            return self.claim_next(connection)

    @staticmethod
    def claim_next(connection, row_lock=""):
        now = time()
        row = connection.execute(
            """
            SELECT id, text FROM jobs
            WHERE status='queued' OR (status='running' AND lease_until <= ?)
            ORDER BY created_at, id LIMIT 1
            """ + row_lock,
            (now,),
        ).fetchone()
        if row is None:
            return None
        lease = uuid4().hex
        connection.execute(
            "UPDATE jobs SET status='running', lease=?, lease_until=? WHERE id=?",
            (lease, now + LEASE_SECONDS, row["id"]),
        )
        return ClaimedJob(row["id"], row["text"], lease)

    def finish(self, job, result):
        status = "done" if result is not None else "failed"
        result_json = dumps(result, ensure_ascii=False, allow_nan=False) if result is not None else None
        route = result["route"] if result is not None else None
        with self.connection() as connection:
            return connection.execute(
                """
                UPDATE jobs SET status=?, result=?, route=?, lease=NULL, lease_until=NULL
                WHERE id=? AND status='running' AND lease=?
                """,
                (status, result_json, route, job.id, job.lease),
            ).rowcount == 1

    @staticmethod
    def public_job(row):
        result = loads(row["result"]) if row["result"] is not None else None
        if result is not None:
            result.setdefault("model_label", result["label"])
            result.setdefault("moderation_label", label_for_review(result["label"], result["route"]))
            if "notes" not in result:
                result["notes"] = moderation_notes(result)
        response = {
            "id": row["id"], "status": row["status"], "result": result,
            "review_label": row["review_label"],
        }
        if row["status"] == "failed":
            response["error"] = "Lượt chấm điểm thất bại. Có thể gửi lại bài để thử lại."
        return response

    def get(self, job_id):
        with self.connection() as connection:
            row = connection.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
        return self.public_job(row) if row is not None else None

    def review_queue(self, limit):
        with self.connection() as connection:
            rows = connection.execute(
                """
                SELECT * FROM jobs
                WHERE status='done' AND review_label IS NULL AND route IN (?, ?)
                ORDER BY CASE route WHEN ? THEN 0 ELSE 1 END, created_at, id LIMIT ?
                """,
                (*REVIEW_ROUTES, REVIEW_ROUTES[0], limit),
            ).fetchall()
        return [{**self.public_job(row), "text": row["text"]} for row in rows]

    def review(self, job_id, label):
        if label not in LABELS:
            raise ValueError("Nhãn duyệt không hợp lệ.")
        with self.connection() as connection:
            connection.execute(
                "UPDATE jobs SET review_label=?, reviewed_at=? WHERE id=? AND status='done'",
                (label, time(), job_id),
            )
            row = connection.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
        return self.public_job(row) if row is not None else None

    def feedback_csv(self):
        with self.connection() as connection:
            rows = connection.execute(
                """
                SELECT id, text, review_label, result FROM jobs
                WHERE review_label IS NOT NULL ORDER BY reviewed_at, id
                """
            ).fetchall()
        output = StringIO(newline="")
        writer = csv.writer(output)
        writer.writerow(("job_id", "text", "label", "model_label"))
        for row in rows:
            result = loads(row["result"])
            writer.writerow((row["id"], row["text"], row["review_label"], result.get("model_label", result["label"])))
        return output.getvalue()

    def counts(self):
        with self.connection() as connection:
            statuses = connection.execute("SELECT status, COUNT(*) AS total FROM jobs GROUP BY status").fetchall()
            pending = connection.execute(
                "SELECT COUNT(*) AS total FROM jobs WHERE status='done' AND review_label IS NULL AND route IN (?, ?)",
                REVIEW_ROUTES,
            ).fetchone()["total"]
            reviewed = connection.execute(
                "SELECT COUNT(*) AS total FROM jobs WHERE review_label IS NOT NULL"
            ).fetchone()["total"]
        return {"jobs": {row["status"]: int(row["total"]) for row in statuses},
                "pending_review": int(pending), "reviewed": int(reviewed)}

    def ping(self):
        with self.connection() as connection:
            connection.execute("SELECT 1")

    def close(self):
        pass


class PostgresJobStore(JobStore):
    def __init__(self, acasocial_path, port=5433, import_sqlite=None):
        from .postgres_bridge import PostgresConnection

        self.postgres = PostgresConnection(acasocial_path, port)
        try:
            with self.connection() as connection:
                connection.execute("CREATE SCHEMA IF NOT EXISTS step7")
                self.initialize(connection)
                if import_sqlite is not None:
                    copied = self.copy_sqlite(connection, import_sqlite)
                    LOGGER.info("Đã nhập %d tác vụ SQLite vào PostgreSQL.", copied)
        except BaseException:
            self.close()
            raise

    def connection(self):
        return self.postgres.transaction()

    def claim(self):
        with self.connection() as connection:
            return self.claim_next(connection, " FOR UPDATE SKIP LOCKED")

    @staticmethod
    def copy_sqlite(connection, path):
        sqlite_uri = Path(path).resolve(strict=True).as_uri() + "?mode=ro"
        with closing(sqlite3.connect(sqlite_uri, uri=True)) as source:
            records = source.execute(
                """
                SELECT id, text, status, created_at, lease, lease_until, result, route, review_label, reviewed_at
                FROM jobs
                """
            )
            return sum(
                connection.execute(
                    """
                    INSERT INTO jobs (id, text, status, created_at, lease, lease_until, result, route,
                                      review_label, reviewed_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING
                    """,
                    record,
                ).rowcount
                for record in records
            )

    def close(self):
        self.postgres.close()


def apply_classification(result, probabilities, min_label_margin):
    scores = dict(zip(LABELS, probabilities, strict=True))
    label = max(scores, key=scores.__getitem__)
    result["base_model_label"] = result["model_label"]
    result["model_label"] = label
    result["classification_scores"] = scores
    if result.get("label_source") or result["route"] == "low_risk":
        return
    runner_up = max(score for name, score in scores.items() if name != label)
    result["label"] = label
    result["moderation_label"] = (
        label if label != "CLEAN" and scores[label] - runner_up >= min_label_margin else None
    )
    result["notes"] = moderation_notes(result)


def inference_result(probabilities, text, thresholds, checkpoint, shadow_thresholds=None, *, classifier=None):
    result = make_decision(probabilities, thresholds, text=text)
    result["checkpoint_sha256"] = checkpoint
    result["thresholds"] = asdict(thresholds)
    classification_scores = None
    if classifier is not None:
        classification_scores = classifier.score(text, probabilities)
        apply_classification(result, classification_scores, thresholds.min_label_margin)
        result["classifier_sha256"] = classifier.sha256
    if shadow_thresholds is not None:
        shadow = make_decision(probabilities, shadow_thresholds, text=text)
        if classification_scores is not None:
            apply_classification(shadow, classification_scores, shadow_thresholds.min_label_margin)
        result["shadow"] = {
            "thresholds": asdict(shadow_thresholds),
            "route": shadow["route"],
            "moderation_label": shadow["moderation_label"],
            "label_source": shadow.get("label_source"),
            "review_signals": shadow.get("review_signals", []),
            "notes": shadow["notes"],
        }
    return result


def work_queue(store, score, thresholds, stop, wake, *, checkpoint, shadow_thresholds=None, classifier=None):
    while not stop.is_set():
        try:
            job = store.claim()
        except (sqlite3.Error, ConnectionError):
            LOGGER.exception("Không thể lấy tác vụ kiểm duyệt.")
            stop.wait(0.25)
            continue
        if job is None:
            wake.wait(0.25)
            wake.clear()
            continue

        try:
            started = perf_counter()
            result = inference_result(
                score(job.text), job.text, thresholds, checkpoint, shadow_thresholds, classifier=classifier,
            )
            result["inference_ms"] = round(1000 * (perf_counter() - started), 2)
        except Exception:
            LOGGER.exception("Chấm điểm thất bại cho tác vụ %s.", job.id)
            result = None
        try:
            store.finish(job, result)
        except (sqlite3.Error, ConnectionError):
            LOGGER.exception("Không thể lưu kết quả cho tác vụ %s.", job.id)


@dataclass
class ContentModerationWorker:
    store: JobStore
    thread: Thread
    wake: Event

    def check_ready(self):
        if not self.thread.is_alive():
            raise ConnectionError("Worker Step 7 chưa sẵn sàng.")
        try:
            self.store.ping()
        except (sqlite3.Error, ConnectionError) as error:
            raise ConnectionError("Cơ sở dữ liệu kiểm duyệt chưa sẵn sàng.") from error

    def submit(self, text):
        text = clean_text(text)
        if not text:
            raise ValueError("Bài viết trống sau khi chuẩn hóa.")
        job_id = self.store.enqueue(text)
        self.wake.set()
        return job_id


@contextmanager
def run_moderation_worker(service_dir, store):
    stop, wake = Event(), Event()
    try:
        thresholds = Thresholds(**loads((service_dir / "thresholds.json").read_text(encoding="utf-8")))
        shadow_thresholds = None
        shadow_config = os.getenv("STEP7_SHADOW_THRESHOLDS", "").strip()
        if shadow_config:
            try:
                shadow_thresholds = Thresholds(**(asdict(thresholds) | loads(shadow_config)))
            except (ValueError, TypeError):
                LOGGER.warning("Cấu hình STEP7_SHADOW_THRESHOLDS không hợp lệ, dùng chính sách hiện tại.")
        model_dir = service_dir / "model"
        checkpoint = checkpoint_sha256(model_dir)
        classifier = classification_head_for(model_dir, checkpoint)
        score = load_scorer(model_dir)
        thread = Thread(
            target=work_queue,
            args=(store, score, thresholds, stop, wake),
            kwargs={"checkpoint": checkpoint, "shadow_thresholds": shadow_thresholds, "classifier": classifier},
            daemon=True,
        )
        thread.start()
        try:
            yield ContentModerationWorker(store, thread, wake)
        finally:
            stop.set()
            wake.set()
            thread.join(timeout=5)
    finally:
        store.close()


def create_app(service_dir=None, database_path=None, *, acasocial_path=None, use_postgres=False,
               postgres_port=5433, import_sqlite=None):
    from fastapi import FastAPI, HTTPException, Query
    from fastapi.responses import Response
    from pydantic import BaseModel, Field

    service_dir = Path(service_dir) if service_dir is not None else MODERATION_DIR
    database_path = Path(database_path) if database_path is not None else service_dir / "moderation.sqlite3"

    class ModerationRequest(BaseModel):
        text: str = Field(min_length=1)

    class ReviewRequest(BaseModel):
        label: Literal["CLEAN", "OFFENSIVE", "HATE", "SPAM"]

    @asynccontextmanager
    async def lifespan(app):
        if use_postgres or acasocial_path is not None:
            store = PostgresJobStore(acasocial_path, postgres_port, import_sqlite)
        else:
            store = JobStore(database_path)
        with run_moderation_worker(service_dir, store) as worker:
            app.state.store = store
            app.state.worker = worker
            yield

    app = FastAPI(title="API kiểm duyệt tiếng Việt", version="1.0", lifespan=lifespan)

    @app.get("/api/v1/health")
    def health():
        try:
            app.state.worker.check_ready()
        except ConnectionError as error:
            raise HTTPException(status_code=503, detail=str(error)) from error
        return {"status": "ok"}

    @app.post("/api/v1/moderate", status_code=202)
    def moderate(request: ModerationRequest):
        try:
            job_id = app.state.worker.submit(request.text)
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error
        return {"id": job_id, "status": "queued"}

    @app.get("/api/v1/moderate/{job_id}")
    def result(job_id: str):
        job = app.state.store.get(job_id)
        if job is None:
            raise HTTPException(status_code=404, detail="Không tìm thấy tác vụ.")
        return job

    @app.get("/api/v1/review")
    def review_queue(limit: int = Query(default=20, ge=1, le=100)):
        return app.state.store.review_queue(limit)

    @app.post("/api/v1/moderate/{job_id}/review")
    def review(job_id: str, request: ReviewRequest):
        job = app.state.store.review(job_id, request.label)
        if job is None:
            raise HTTPException(status_code=404, detail="Không tìm thấy tác vụ.")
        if job["status"] != "done":
            raise HTTPException(status_code=409, detail="Tác vụ chưa có kết quả để duyệt.")
        return job

    @app.get("/api/v1/metrics")
    def metrics():
        return app.state.store.counts()

    @app.get("/api/v1/feedback.csv")
    def feedback():
        return Response(
            content=app.state.store.feedback_csv(),
            media_type="text/csv",
            headers={"Content-Disposition": 'attachment; filename="feedback.csv"'},
        )

    return app


def find_member(archive, name):
    entries = [item for item in archive.infolist() if not item.is_dir() and PurePosixPath(item.filename).name == name]
    if len(entries) != 1:
        raise ValueError(f"ZIP cần đúng một tệp {name}.")
    return entries[0]


REQUIREMENTS = """\
fastapi>=0.115.2,<1
uvicorn>=0.30,<1
torch>=2.6
transformers==5.24.1
tokenizers==0.23.1
huggingface-hub>=1.32.0,<3.0
safetensors==0.8.0
"""


README = """\
# Bước 7 · API kiểm duyệt

Giải nén ZIP rồi chạy hai lệnh sau trong thư mục vừa giải nén bằng Python 3.11 trở lên.

    python -m pip install -r requirements.txt
    python -m uvicorn step7_api:create_app --factory --host 127.0.0.1 --port 8000

Mở http://127.0.0.1:8000/docs để thử API.

| Endpoint | Cách dùng |
| --- | --- |
| POST /api/v1/moderate | Gửi JSON có trường text. Phản hồi 202 trả ID tác vụ. |
| GET /api/v1/moderate/{id} | Kiểm tra trạng thái và đọc nhãn, điểm vi phạm, các điểm nhãn và đề xuất xử lý. |
| GET /api/v1/review | Xem các bài đang đợi người duyệt, ưu tiên bài có điểm vi phạm cao. |
| POST /api/v1/moderate/{id}/review | Gửi JSON có trường label với một trong bốn nhãn CLEAN, OFFENSIVE, HATE, SPAM. |
| GET /api/v1/metrics | Xem số tác vụ theo trạng thái và số bài đã duyệt. |
| GET /api/v1/feedback.csv | Xuất văn bản đã chuẩn hóa, nhãn người duyệt và nhãn mô hình. |

Điểm vi phạm là 1 − P(CLEAN) theo softmax trên bốn nhãn. Các ngưỡng lấy từ báo cáo Bước 6.
Văn bản dài được chấm theo các đoạn token có chồng lấn. Kết quả giữ phân phối điểm của đoạn có rủi ro cao nhất.
Khi mô hình chọn CLEAN, quy tắc bổ sung đưa các cụm xúc phạm trực tiếp và bài gần như toàn nội dung lặp vào diện xem xét, với nhãn tương ứng OFFENSIVE và SPAM. Kết quả giữ điểm gốc, `model_label` và `label_source` để phân biệt nguồn của nhãn.
`moderation_label` là nhãn hiển thị cho kiểm duyệt viên. Trường này có giá trị `null` khi bài cần xem xét mà mô hình dự đoán CLEAN hoặc hai nhãn đứng đầu quá sát nhau. `model_label` lưu dự đoán gốc.
`review_signals` ghi nhận dấu hiệu đe dọa hoặc chia sẻ thông tin liên hệ riêng tư để chuyển người duyệt.
review_high đưa bài vào hàng chờ ưu tiên. review đưa bài vào hàng chờ thông thường.
low_risk là đề xuất rủi ro thấp. Kết quả duyệt cuối cùng được ghi qua endpoint review.

SQLite tạo moderation.sqlite3 khi API khởi động và giữ tác vụ cùng phản hồi duyệt giữa các lần chạy.
"""


def build_bundle(model_zip, evaluation_zip, output):
    output = Path(output).resolve()
    output.parent.mkdir(parents=True, exist_ok=True)

    with ZipFile(evaluation_zip) as archive:
        report = loads(archive.read(find_member(archive, "evaluation_metrics.json")))
    if tuple(report["label_order"]) != LABELS:
        raise ValueError("Thứ tự nhãn trong báo cáo Bước 6 không khớp.")
    tuning = report["threshold_tuning"]
    if tuning["score"] != "1 - P(CLEAN), softmax over the four label logits":
        raise ValueError("Cách tính điểm vi phạm trong Bước 6 không khớp.")
    thresholds = {
        name: policy["threshold"] if policy is not None else None
        for name, policy in tuning["policies"].items()
    }
    Thresholds(**thresholds)

    with TemporaryDirectory(prefix="step7_", dir=output.parent) as directory:
        stage = Path(directory)
        model_dir = stage / "model"
        model_dir.mkdir()
        with ZipFile(model_zip) as archive:
            prompt_member = find_member(archive, "prompt_config.json")
            prompt = loads(archive.read(prompt_member))
            if tuple(prompt["label_order"]) != LABELS:
                raise ValueError("Thứ tự nhãn trong checkpoint Bước 5 không khớp.")
            parent = PurePosixPath(prompt_member.filename).parent
            members = archive.namelist()
            for name in (*REQUIRED_MODEL_FILES, *OPTIONAL_MODEL_FILES):
                member = str(parent / name)
                count = members.count(member)
                if count > 1 or (name in REQUIRED_MODEL_FILES and count != 1):
                    raise ValueError(f"ZIP mô hình cần đúng một tệp {name} trong thư mục checkpoint.")
                if count:
                    with archive.open(member) as original, (model_dir / name).open("wb") as extracted:
                        copyfileobj(original, extracted)

        (stage / "thresholds.json").write_text(dumps(thresholds, indent=2) + "\n", encoding="utf-8", newline="\n")
        (stage / "requirements.txt").write_text(REQUIREMENTS, encoding="utf-8", newline="\n")
        (stage / "README.md").write_text(README, encoding="utf-8", newline="\n")
        copy2(Path(__file__), stage / "step7_api.py")
        staged_zip = stage / "bundle.zip"
        with ZipFile(staged_zip, "w", compression=ZIP_DEFLATED, compresslevel=1) as archive:
            for path in sorted((*model_dir.iterdir(), stage / "step7_api.py", stage / "thresholds.json",
                                stage / "requirements.txt", stage / "README.md")):
                archive.write(path, arcname=path.relative_to(stage).as_posix())
        staged_zip.replace(output)
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Đóng gói API Bước 7 từ checkpoint Bước 5 và báo cáo Bước 6.")
    parser.add_argument("--model", required=True, type=Path)
    parser.add_argument("--evaluation", required=True, type=Path)
    parser.add_argument("--output", default=Path("artifacts/step7_service.zip"), type=Path)
    args = parser.parse_args()
    print(build_bundle(args.model, args.evaluation, args.output))
