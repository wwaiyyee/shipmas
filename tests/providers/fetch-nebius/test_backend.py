import json
import os
import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "integrations/fetch-agent"))
from backend_client import backend_query, render


def sample():
    stamp = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    return {"data": {"kind": "RESULT", "provenance": "SELF_REPORTED", "answer": "untrusted",
                     "assessment": {"verdict": "CONSISTENT", "min": 8, "max": 10,
                                    "contributorCount": 2, "observedAt": [stamp, stamp],
                                    "limitations": ["Self-reported"], "physicalPresenceVerified": False}}}


@patch.dict(os.environ, {"FETCH_BACKEND_URL": "https://api.example.com",
                         "FETCH_BACKEND_SECRET": "x" * 32}, clear=True)
class BackendTest(unittest.IsolatedAsyncioTestCase):
    async def test_authenticated_lookup(self):
        def handle(req):
            self.assertEqual(str(req.url), "https://api.example.com/api/intelligence/query")
            self.assertEqual(req.headers["authorization"], "Bearer " + "x" * 32)
            self.assertEqual(json.loads(req.content), {"question": "Queue?"})
            return httpx.Response(200, json=sample())

        with httpx_client(handle):
            reply = await backend_query()("Queue?")
        self.assertIn("8–10", reply)
        self.assertNotIn("untrusted", reply)

    async def test_production_avoids_unreachable_binding_without_crossing_previews(self):
        for env, domain, expected in [
            ("production", "live.example.com", "https://live.example.com"),
            ("production", "", "https://api.example.com"),
            ("preview", "live.example.com", "http://internal.test/app"),
            ("development", "live.example.com", "http://internal.test/app"),
        ]:
            with self.subTest(env=env, domain=domain), patch.dict(os.environ, {
                "APP_SERVICE_URL": "http://internal.test/app",
                "VERCEL_ENV": env, "VERCEL_PROJECT_PRODUCTION_URL": domain,
            }):
                calls = []

                def handle(req):
                    calls.append(str(req.url))
                    if env == "production" and req.url.host == "internal.test":
                        raise httpx.ConnectError("unreachable binding")
                    return httpx.Response(200, json=sample())

                with httpx_client(handle):
                    await backend_query()("Queue?")
                self.assertEqual(calls, [expected + "/api/intelligence/query"])

    def test_invalid_public_origin_is_rejected(self):
        for origin in ["http://example.com", "https://user@example.com", "https://example.com/path"]:
            with patch.dict(os.environ, {"VERCEL_ENV": "production", "FETCH_BACKEND_URL": origin,
                                         "APP_SERVICE_URL": "http://internal.test"}):
                with self.assertRaises(ValueError):
                    backend_query()

    async def test_redirect_never_followed(self):
        def redirect(req):
            self.assertEqual(req.url.host, "api.example.com")
            return httpx.Response(307, headers={"location": "https://other.example.com/"})

        with self.assertLogs("backend_client", level="WARNING") as logged, httpx_client(redirect), self.assertRaises(ConnectionError):
            await backend_query()("Queue?")

        self.assertEqual(logged.output, ["WARNING:backend_client:Intelligence query HTTP 307"])

    def test_insufficient_distinguishes_expired_from_missing_without_showing_old_counts(self):
        for excluded in (False, True):
            for count in (0, 1):
                with self.subTest(excluded=excluded, count=count):
                    payload = sample()
                    a = payload["data"]["assessment"]
                    a.update(verdict="INSUFFICIENT", contributorCount=count,
                             observedAt=a["observedAt"][:count], min=None, max=None)
                    if excluded:
                        a["limitations"].append("Reports outside the time window were excluded.")
                    reply = render(payload)
                    self.assertEqual("expired" in reply, excluded and count == 0)
                    self.assertIn("15 minutes", reply)
                    self.assertIn("vercel.app/ask", reply)
                    self.assertNotIn("in line", reply)

    async def test_limit_is_separate_from_a_verdict(self):
        with httpx_client(lambda req: httpx.Response(429)):
            self.assertIn("limit reached", await backend_query()("Queue?"))

    def test_aggregate_only(self):
        payload = sample()
        payload["data"].update(user_id="private-user", agreement_pct=99)
        message = render(payload)
        self.assertIn("consistent self-reports", message)
        self.assertIn("cannot verify", message)
        for field in ("private-user", "99", *payload["data"]["assessment"]["observedAt"]):
            self.assertNotIn(field, message)

    def test_bad_evidence(self):
        for change in [{"physicalPresenceVerified": True}, {"max": 99}, {"min": True},
                       {"observedAt": ["2000-01-01T00:00:00Z"] * 2}]:
            payload = sample()
            payload["data"]["assessment"].update(change)
            with self.assertRaises(ValueError):
                render(payload)

    def test_disagreement_never_estimates(self):
        payload = sample()
        payload["data"]["assessment"].update(verdict="CONTRADICTORY", max=20)
        self.assertNotIn("20", render(payload))


def httpx_client(handler):
    client = httpx.AsyncClient
    return patch("backend_client.httpx.AsyncClient",
                 side_effect=lambda **kw: client(transport=httpx.MockTransport(handler), **kw))
