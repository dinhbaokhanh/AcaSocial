"""AI service: gợi ý tag và kiểm duyệt bài đăng.

    uvicorn app.main:app --port 8087
"""
import hmac
import os
from contextlib import ExitStack, asynccontextmanager
from typing import Literal

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field
from sentence_transformers import SentenceTransformer
from starlette.concurrency import run_in_threadpool

from app.config import INTERNAL_SERVICE_TOKEN, LOCAL_MODERATION_ENABLED, MODEL_NAME
from app.content_moderation.engine import (
    MODERATION_DIR,
    ContentModerationWorker,
    PostgresJobStore,
    run_moderation_worker,
)
from app.moderation import (
    POLICY_VERSION,
    ModerationRequest,
    ModerationResult,
    ModerationResultWithModel,
    moderate_with_configured_provider,
    moderate_with_local_model,
)
from app.tagger import PrototypeTagger

state: dict = {}


@asynccontextmanager
async def lifespan(_: FastAPI):
    with ExitStack() as resources:
        try:
            state["tagger"] = PrototypeTagger.load(SentenceTransformer(MODEL_NAME))
            if LOCAL_MODERATION_ENABLED:
                port = int(os.getenv("PGPORT", "5432"))
                store = PostgresJobStore(None, port)
                state["moderation_worker"] = resources.enter_context(run_moderation_worker(MODERATION_DIR, store))
            yield
        finally:
            state.clear()


app = FastAPI(title="AcaSocial AI Service", lifespan=lifespan)


def require_internal_token(x_internal_token: str = Header(default="")):
    if not INTERNAL_SERVICE_TOKEN or not hmac.compare_digest(x_internal_token, INTERNAL_SERVICE_TOKEN):
        raise HTTPException(status_code=403, detail="Invalid internal service token")


@app.post(
    "/internal/ai/moderate",
    response_model=ModerationResultWithModel | ModerationResult,
    dependencies=[Depends(require_internal_token)],
)
async def moderate_post(req: ModerationRequest):
    worker: ContentModerationWorker | None = state.get("moderation_worker")
    if worker is None and (req.policyVersion != POLICY_VERSION or len(req.content) > 20000):
        raise HTTPException(status_code=422, detail="Unsupported moderation policy version or content length")
    try:
        if worker is not None:
            return await moderate_with_local_model(req, worker)
        return await run_in_threadpool(moderate_with_configured_provider, req)
    except Exception as error:
        raise HTTPException(status_code=503, detail="AI analysis unavailable; use manual review") from error


@app.get("/internal/ai/moderate/health")
def moderation_health():
    worker: ContentModerationWorker | None = state.get("moderation_worker")
    if worker is None:
        raise HTTPException(status_code=503, detail="Step 7 is not configured")
    try:
        worker.check_ready()
    except ConnectionError as error:
        raise HTTPException(status_code=503, detail="Step 7 is unavailable") from error
    return {"status": "ok"}


class TagRequest(BaseModel):
    title: str = Field(default="", max_length=300)
    content: str = Field(min_length=1, max_length=20000)


class SuggestedTag(BaseModel):
    slug: str
    name: str
    level: str
    tagId: str | None
    topicId: str | None
    score: float
    source: str


class TagResponse(BaseModel):
    status: Literal["ok", "low_confidence", "off_topic"]
    tags: list[SuggestedTag]
    related: list[SuggestedTag]
    model: str


@app.get("/health")
def health():
    return {"status": "ok" if "tagger" in state else "loading"}


@app.post("/internal/ai/tag", response_model=TagResponse, dependencies=[Depends(require_internal_token)])
def suggest_tags(req: TagRequest):
    tagger: PrototypeTagger = state["tagger"]
    result = tagger.analyze(req.title, req.content)

    def to_dto(s):
        tag = tagger.tags[s.slug]
        return SuggestedTag(slug=s.slug, name=tag["name"], level=tag["level"], tagId=tag["tag_id"],
                            topicId=tag["topic_id"], score=s.score, source=s.source)

    return TagResponse(model=MODEL_NAME, status=result.status, tags=[to_dto(s) for s in result.tags],
                       related=[to_dto(s) for s in result.related])
