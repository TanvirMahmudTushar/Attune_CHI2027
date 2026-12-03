"""RFC 9457 problem+json errors. Validation errors never echo the submitted values back
(they could contain a person's free text)."""

from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from attune.logging import get_logger

log = get_logger("errors")

PROBLEM = "application/problem+json"


def problem(status: int, title: str, detail: str | None = None, *, headers: dict[str, str] | None = None, **extra: object) -> JSONResponse:
    body: dict[str, object] = {"type": "about:blank", "title": title, "status": status}
    if detail:
        body["detail"] = detail
    body.update(extra)
    return JSONResponse(body, status_code=status, media_type=PROBLEM, headers=headers)


class NotReady(Exception):
    """The first programme snapshot is still being built."""


def install(app: FastAPI) -> None:
    @app.exception_handler(StarletteHTTPException)
    async def http_error(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        titles = {404: "Not found", 405: "Method not allowed", 413: "Request too large", 429: "Too many requests"}
        return problem(exc.status_code, titles.get(exc.status_code, "Request failed"),
                       str(exc.detail) if exc.detail else None, headers=getattr(exc, "headers", None))

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
        errors = [
            {"location": ".".join(str(p) for p in e.get("loc", ())), "message": e.get("msg", "invalid")}
            for e in exc.errors()
        ]
        return problem(422, "Invalid request", "Some fields are missing or out of range.", errors=errors)

    @app.exception_handler(NotReady)
    async def not_ready(_: Request, __: NotReady) -> JSONResponse:
        return problem(503, "Warming up", "The programme is still loading. Try again in a few seconds.",
                       headers={"Retry-After": "5"})

    @app.exception_handler(Exception)
    async def unexpected(_: Request, exc: Exception) -> JSONResponse:
        log.exception("unhandled error: %s", type(exc).__name__)
        return problem(500, "Something went wrong", "The error has been logged without any personal data.")
