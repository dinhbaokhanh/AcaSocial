# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS moderation-postgres
WORKDIR /content-moderation
COPY app/content_moderation/package.json app/content_moderation/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM python:3.12-slim AS moderation-checkpoint
WORKDIR /model
COPY app/content_moderation/model/model.safetensors.gz .
RUN python -m gzip -d model.safetensors.gz

FROM python:3.12-slim

WORKDIR /app
ENV PIP_NO_CACHE_DIR=1 \
    HF_HOME=/app/.hf \
    PYTHONUNBUFFERED=1

RUN pip install --upgrade pip \
    && pip install "torch>=2.6" --index-url https://download.pytorch.org/whl/cpu
COPY requirements.txt .
RUN pip install -r requirements.txt

ARG EMBEDDING_MODEL=intfloat/multilingual-e5-large
ENV EMBEDDING_MODEL=${EMBEDDING_MODEL}
RUN python -c "import os; from sentence_transformers import SentenceTransformer; SentenceTransformer(os.environ['EMBEDDING_MODEL'])"
ENV HF_HUB_OFFLINE=1

COPY taxonomy.json .
COPY model ./model
COPY --exclude=content_moderation/model/model.safetensors.gz app/ ./app/
COPY --from=moderation-checkpoint /model/model.safetensors ./app/content_moderation/model/
COPY --from=moderation-postgres /usr/local/bin/node /usr/local/bin/node
COPY --from=moderation-postgres /content-moderation/node_modules ./app/content_moderation/node_modules

EXPOSE 8087
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8087"]
