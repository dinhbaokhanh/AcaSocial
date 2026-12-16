import os

MODEL_NAME = os.getenv("EMBEDDING_MODEL", "intfloat/multilingual-e5-large")
INTERNAL_SERVICE_TOKEN = os.getenv("INTERNAL_SERVICE_TOKEN", "")
PORT = int(os.getenv("PORT", "8087"))
LOCAL_MODERATION_ENABLED = os.getenv("STEP7_ENABLED", "false").strip().lower() == "true"

# Ngưỡng gợi ý, chọn bằng ai-lab/scripts/calibrate.py.
TAG_MIN_SIMILARITY = float(os.getenv("TAG_MIN_SIMILARITY", "0.89"))
TAG_RELATED_MAX_GAP = float(os.getenv("TAG_RELATED_MAX_GAP", "0.005"))
TAG_MAX_RELATED = int(os.getenv("TAG_MAX_RELATED", "2"))
TAG_KEYWORD_BONUS = float(os.getenv("TAG_KEYWORD_BONUS", "0.03"))
# Bài còn ít hơn số từ này sau khi bỏ keyword (VD: spam "csdl csdl") thì không gợi ý tag.
TAG_MIN_CONTENT_WORDS = int(os.getenv("TAG_MIN_CONTENT_WORDS", "3"))
