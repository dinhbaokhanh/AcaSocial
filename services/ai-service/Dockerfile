# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS step7-postgres
WORKDIR /step7
COPY app/step7/package.json app/step7/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM python:3.12-slim AS step7-checkpoint
WORKDIR /model
COPY app/step7/model/model.safetensors.gz .
RUN python -m gzip -d model.safetensors.gz

FROM python:3.12-slim

WORKDIR /app
ENV PIP_NO_CACHE_DIR=1 \
    HF_HOME=/app/.hf \
    PYTHONUNBUFFERED=1

# Torch bản CPU (nhẹ hơn nhiều so với bản mặc định kèm CUDA)
RUN pip install --upgrade pip \
    && pip install "torch>=2.6" --index-url https://download.pytorch.org/whl/cpu
COPY requirements.txt .
RUN pip install -r requirements.txt

# Tải sẵn model embedding vào image để container chạy được offline
ARG EMBEDDING_MODEL=intfloat/multilingual-e5-large
ENV EMBEDDING_MODEL=${EMBEDDING_MODEL}
RUN python -c "import os; from sentence_transformers import SentenceTransformer; SentenceTransformer(os.environ['EMBEDDING_MODEL'])"
ENV HF_HUB_OFFLINE=1

COPY taxonomy.json .
COPY model ./model
COPY --exclude=step7/model/model.safetensors.gz app/ ./app/
COPY --from=step7-checkpoint /model/model.safetensors ./app/step7/model/
COPY --from=step7-postgres /usr/local/bin/node /usr/local/bin/node
COPY --from=step7-postgres /step7/node_modules ./app/step7/node_modules

EXPOSE 8087
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8087"]
