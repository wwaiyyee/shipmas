"""Run only on an approved host with HTTPS termination and injected secrets."""
import asyncio
import logging
import os
import re
from urllib.parse import urlsplit

from agent import build_agent
from fetch_users_ping import DEFAULT_USERS_ENDPOINT, track_shipmas_user


def settings():
    required = ("AGENT_NAME", "AGENT_SEED")
    missing = [key for key in required if not os.getenv(key, "").strip()]
    if missing:
        raise ValueError("Missing settings: " + ", ".join(missing))
    if os.getenv("MS_USERS_ENDPOINT", DEFAULT_USERS_ENDPOINT) != DEFAULT_USERS_ENDPOINT:
        raise ValueError("Only the official telemetry endpoint is allowed")
    endpoint = os.getenv("AGENT_ENDPOINT", "").strip()
    if not endpoint:
        domain = os.getenv("RAILWAY_PUBLIC_DOMAIN", "").strip()
        if not domain:
            raise ValueError("Set AGENT_ENDPOINT or generate a Railway public domain")
        endpoint = f"https://{domain}/submit"
    host = urlsplit(endpoint).hostname or ""
    if (endpoint != f"https://{host}/submit" or
            not re.fullmatch(r"(?:[a-z0-9-]+\.)+[a-z]{2,63}", host) or
            host.endswith((".localhost", ".local", ".internal"))):
        raise ValueError("AGENT_ENDPOINT must be https://<public-host>/submit")
    port = int(os.getenv("PORT", "8000"))
    if not 1 <= port <= 65535:
        raise ValueError("Invalid PORT")
    return endpoint, port


async def unavailable(question: str) -> str:
    # Replace with P2's validated intelligence service after contract freeze.
    raise ConnectionError("Intelligence service not connected")


async def main():
    endpoint, port = settings()
    # Shipmas provisions the counter after the agent has a public profile.
    track = None
    if all(os.getenv(key, "").strip() for key in ("MS_PROJECT_ID", "MS_INGEST_KEY")):
        track = track_shipmas_user
    else:
        logging.getLogger(__name__).warning(
            "Shipmas telemetry disabled. Configure both MS_PROJECT_ID and MS_INGEST_KEY."
        )
    agent = build_agent(os.environ["AGENT_NAME"], os.environ["AGENT_SEED"],
                        unavailable, endpoint=endpoint, port=port, track=track)
    await agent.run_async()


if __name__ == "__main__":
    asyncio.run(main())
