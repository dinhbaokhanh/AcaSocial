FROM python:3.11-slim-bookworm AS checkpoint
WORKDIR /model
COPY model/model.safetensors.gz .
RUN python -m gzip -d model.safetensors.gz

FROM node:22-bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates libgomp1 python3-venv \
    && rm -rf /var/lib/apt/lists/* \
    && python3 -m venv /opt/venv
ENV PATH="/opt/venv/bin:${PATH}" PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu "torch>=2.6" \
    && pip install --no-cache-dir -r requirements.txt
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

COPY run_step7.py step7_api.py postgres_bridge.py postgres_bridge.cjs thresholds.json ./
COPY model/*.json ./model/
COPY --from=checkpoint /model/model.safetensors ./model/

USER node
CMD ["python", "run_step7.py"]
