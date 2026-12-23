"""A small in-memory sliding-window rate limiter.

Deliberately simple (no Redis, no external dependency) since this is a
single-process prototype — see docs/limitations.md. Keyed by client IP.
"""
from __future__ import annotations

import time
from collections import defaultdict

from fastapi import HTTPException, Request

from app.core.config import get_settings

_WINDOW_SECONDS = 60
_hits: dict[str, list[float]] = defaultdict(list)


def rate_limit(request: Request) -> None:
    settings = get_settings()
    limit = settings.rate_limit_per_minute
    if limit <= 0:
        return
    key = request.client.host if request.client else "unknown"
    now = time.monotonic()
    window = _hits[key]
    window[:] = [t for t in window if now - t < _WINDOW_SECONDS]
    if len(window) >= limit:
        raise HTTPException(status_code=429, detail="Too many requests — please slow down and try again shortly.")
    window.append(now)
