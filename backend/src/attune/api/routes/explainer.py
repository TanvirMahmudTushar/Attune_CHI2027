"""Paper explainer: upload a PDF, follow progress, watch a narrated, animated video of it."""

from __future__ import annotations

import time
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, Response
from fastapi.responses import FileResponse, JSONResponse

from attune.api import schemas as s
from attune.api.errors import problem
from attune.explainer.jobs import STAGES, Busy, ExplainerService, Job
from attune.explainer.pdf import looks_like_pdf

router = APIRouter(prefix="/v1/explainer", tags=["explainer"])

UPLOAD_PATH = "/v1/explainer"
JobId = Annotated[str, Path(pattern=r"^[A-Za-z0-9_-]{20,64}$")]


def service(request: Request) -> ExplainerService:
    return request.app.state.explainer


Svc = Annotated[ExplainerService, Depends(service)]


def _job_out(job: Job, ttl_s: int) -> s.ExplainerJobOut:
    out = s.ExplainerJobOut(id=job.id, state=job.state, stage=job.stage, progress=round(job.progress, 3),
                            message=job.message, error=job.error)
    if job.state == "done" and job.result:
        r = job.result
        out.title, out.duration = r.title, r.duration
        out.chapters = [s.ExplainerChapterOut(**c.model_dump()) for c in r.chapters]
        out.video_url = f"/v1/explainer/{job.id}/video"
        out.captions_url = f"/v1/explainer/{job.id}/captions.vtt"
        out.expires_in_s = max(0, int(ttl_s - (time.time() - (job.finished or time.time()))))
    return out


def _job(svc: ExplainerService, job_id: str) -> Job:
    job = svc.get(job_id)
    if job is None:
        raise HTTPException(404, "No such video. Videos are deleted a while after they are made.")
    return job


@router.get("", response_model=s.ExplainerStatusOut, summary="Is the paper explainer available here?")
def status(svc: Svc) -> s.ExplainerStatusOut:
    st = svc.settings
    reason = svc.unavailable_reason()
    return s.ExplainerStatusOut(
        enabled=reason is None, reason=reason, model=st.groq_model, max_mb=st.explainer_max_mb,
        max_pages=st.explainer_max_pages, ttl_minutes=st.explainer_ttl_minutes,
        stages=[s.ExplainerStage(id=i, label=label) for i, label in STAGES],
    )


@router.post("", status_code=202, response_model=s.ExplainerJobOut, summary="Upload a paper (PDF) to explain",
             responses={413: {"description": "Too large"}, 415: {"description": "Not a PDF"}, 429: {"description": "Busy"}})
async def create(request: Request, svc: Svc) -> s.ExplainerJobOut | JSONResponse:
    """Send the PDF itself as the request body (`Content-Type: application/pdf`). Returns a job to
    poll. The paper's text is sent to Groq to write the script; the PDF is deleted once read."""
    reason = svc.unavailable_reason()
    if reason:
        return problem(503, "Not available", reason)
    ctype = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if ctype not in ("application/pdf", "application/octet-stream"):
        return problem(415, "Not a PDF", "Upload the paper as a PDF file.")
    limit = svc.settings.explainer_max_mb * 1024 * 1024
    body = bytearray()
    async for part in request.stream():
        body += part
        if len(body) > limit:
            return problem(413, "File too large", f"PDFs up to {svc.settings.explainer_max_mb} MB can be explained.")
    if not looks_like_pdf(bytes(body[:1024])):
        return problem(415, "Not a PDF", "That file is not a PDF. Upload the paper as a PDF file.")
    client = request.client.host if request.client else "unknown"
    try:
        job = svc.submit(bytes(body), client)
    except Busy as exc:
        return problem(429, "Busy", str(exc), headers={"Retry-After": str(exc.retry_after)})
    return _job_out(job, svc.settings.explainer_ttl_minutes * 60)


@router.get("/{job_id}", response_model=s.ExplainerJobOut, summary="Progress, and the result once ready")
def get(job_id: JobId, svc: Svc, response: Response) -> s.ExplainerJobOut:
    response.headers["Cache-Control"] = "no-store"
    return _job_out(_job(svc, job_id), svc.settings.explainer_ttl_minutes * 60)


@router.delete("/{job_id}", status_code=204, summary="Delete the video and everything about it now")
def delete(job_id: JobId, svc: Svc) -> Response:
    _job(svc, job_id)
    svc.delete(job_id)
    return Response(status_code=204)


def _ready(svc: ExplainerService, job_id: str) -> Job:
    job = _job(svc, job_id)
    if job.state != "done" or not job.video.exists():
        raise HTTPException(409, "The video is not ready yet.")
    return job


@router.get("/{job_id}/video", summary="The video (MP4, supports range requests)", response_class=FileResponse)
def video(job_id: JobId, svc: Svc, download: Annotated[bool, Query()] = False) -> FileResponse:
    job = _ready(svc, job_id)
    name = "paper-explained.mp4"
    return FileResponse(job.video, media_type="video/mp4", filename=name if download else None,
                        content_disposition_type="attachment" if download else "inline",
                        headers={"Cache-Control": "private, max-age=600"})


@router.get("/{job_id}/captions.vtt", summary="Captions (WebVTT)", response_class=FileResponse)
def captions(job_id: JobId, svc: Svc) -> FileResponse:
    job = _ready(svc, job_id)
    return FileResponse(job.captions, media_type="text/vtt; charset=utf-8", headers={"Cache-Control": "private, max-age=600"})
