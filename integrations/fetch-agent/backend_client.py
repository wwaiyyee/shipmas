"""Server-to-server adapter for the shared intelligence query route."""
from datetime import datetime, timezone
import logging
import json
import os
from typing import Literal
from urllib.parse import urlsplit

import httpx
from pydantic import BaseModel, Field, ValidationError


class Assessment(BaseModel, extra="forbid", strict=True):
    verdict: Literal["CONSISTENT", "CONTRADICTORY", "INSUFFICIENT"]
    min: int | None = Field(ge=0, le=10000)
    max: int | None = Field(ge=0, le=10000)
    contributorCount: int = Field(ge=0, le=3)
    observedAt: list[str] = Field(max_length=3)
    limitations: list[str] = Field(min_length=1)
    physicalPresenceVerified: Literal[False]


def render(payload: object) -> str:
    data = payload.get("data") if isinstance(payload, dict) else None
    if not isinstance(data, dict):
        raise ValueError("Missing result")
    if data.get("kind") == "CLARIFY":
        return "Which approved café do you mean? Please include its name."
    if data.get("kind") == "REJECT":
        return "I can only check public queue counts at approved venues."
    if data.get("kind") != "RESULT":
        raise ValueError("Unexpected result")
    a = Assessment.model_validate(data.get("assessment"))
    if len(a.observedAt) != a.contributorCount:
        raise ValueError("Invalid report count")
    if a.verdict == "INSUFFICIENT":
        excluded = "Reports outside the time window were excluded." in a.limitations
        reason = ("The previous queue reports expired." if excluded and not a.contributorCount
                  else "There are too few recent reports for a queue estimate.")
        return (f"{reason} {a.contributorCount} of 2 required self-reports in the last 15 minutes. "
                "Request a fresh check in RealityCheck: https://the-human-api-nine.vercel.app/ask")
    if a.verdict == "CONTRADICTORY":
        return (f"Human reports disagree. {a.contributorCount} self-reports in the last 15 minutes. "
                "No reliable estimate. Request a fresh check in RealityCheck.")
    if (data.get("provenance") != "SELF_REPORTED" or a.contributorCount < 2
            or a.min is None or a.max is None or not 0 <= a.max - a.min <= 2):
        raise ValueError("Invalid evidence")
    now = datetime.now(timezone.utc)
    oldest_seconds = 0.0
    for stamp in a.observedAt:
        if not stamp.endswith("Z"):
            raise ValueError("Invalid observation time")
        age = (now - datetime.fromisoformat(stamp)).total_seconds()
        if not -30 <= age <= 900:
            raise ValueError("Invalid observation time")
        oldest_seconds = max(oldest_seconds, age)
    count = str(a.min) if a.min == a.max else f"{a.min}–{a.max}"
    return (f"The Human API: {count} in line. {a.contributorCount} consistent self-reports "
            f"within the last {min(15, int(oldest_seconds // 60) + 1)} min. Agreement cannot verify presence or truth.")


def backend_query():
    bound = os.getenv("APP_SERVICE_URL", "").strip()
    # Use the public app route in production. Preview bindings must remain
    # isolated, and neither incoming headers nor chat content can select a host.
    configured = os.getenv("FETCH_BACKEND_URL", "").strip()
    domain = os.getenv("VERCEL_PROJECT_PRODUCTION_URL", "").strip()
    if os.getenv("VERCEL_ENV") == "production" and (domain or configured):
        bound = ""
        if domain:
            configured = "https://" + domain
    origin = (bound or configured).rstrip("/")
    secret = os.getenv("FETCH_BACKEND_SECRET", "").strip()
    if origin:
        url = urlsplit(origin)
        if (not url.hostname or url.username is not None or (url.path and not bound) or url.query or url.fragment
                or url.scheme not in ({"https", "http"} if bound else {"https"}) or not secret or len(secret) < 32):
            raise ValueError("Set a trusted HTTPS backend origin and a strong service secret")

    async def query(question: str) -> str:
        if not origin:
            raise ConnectionError("Intelligence backend not configured")
        logging.getLogger(__name__).info("Intelligence query route: %s", "binding" if bound else "https")
        try:
            async with httpx.AsyncClient(timeout=9, follow_redirects=False, trust_env=False) as client:
                async with client.stream("POST", origin + "/api/intelligence/query",
                                         headers={"Authorization": "Bearer " + secret},
                                         json={"question": question}) as response:
                    if response.status_code != 200:
                        logging.getLogger(__name__).warning("Intelligence query HTTP %d", response.status_code)
                        if response.status_code == 429:
                            return "Queue lookup limit reached. Please try again later."
                        raise ConnectionError("Intelligence unavailable")
                    body = bytearray()
                    async for chunk in response.aiter_bytes():
                        if len(body) + len(chunk) > 32768:
                            raise ValueError("Oversized response")
                        body.extend(chunk)
            return render(json.loads(body))
        except (httpx.HTTPError, ValidationError, ValueError, RecursionError) as error:
            logging.getLogger(__name__).warning("Intelligence query failed: %s", type(error).__name__)
            raise ConnectionError("Invalid intelligence response") from error

    return query
