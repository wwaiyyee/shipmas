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

    async def test_redirect_never_followed(self):
        def redirect(req):
            self.assertEqual(req.url.host, "api.example.com")
            return httpx.Response(307, headers={"location": "https://other.example.com/"})

        with self.assertLogs("backend_client", level="WARNING") as logged, httpx_client(redirect), self.assertRaises(ConnectionError):
            await backend_query()("Queue?")

        self.assertEqual(logged.output, ["WARNING:backend_client:Intelligence query HTTP 307"])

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
