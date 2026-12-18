import os
import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "integrations/fetch-agent"))
import main
from agent import TextContent
from test_backend import httpx_client, sample


@patch.dict(os.environ, {"AGENT_SEED": "fixture", "FETCH_BACKEND_SECRET": "s"*32,
                         "APP_SERVICE_URL": "http://app.test/binding/",
                         "FETCH_BACKEND_URL": "https://wrong.test"}, clear=True)
class ServiceTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app),
                                        base_url="https://example.test")
        self.addAsyncCleanup(self.client.aclose)
        sender = main.Identity.from_seed("test-sender", 0)
        target = main.Identity.from_seed("fixture", 0)
        msg = main.ChatMessage(msg_id=uuid4(), timestamp=datetime.now(timezone.utc),
                               content=[TextContent(type="text", text="Queue?")])
        self.env = main.Envelope(version=1, sender=sender.address, target=target.address,
                                 session=uuid4(), schema_digest=main.Model.build_schema_digest(msg))
        self.env.encode_payload(msg.model_dump_json())
        self.env.sign(sender)

    async def test_probe_and_missing_binding(self):
        headers = {"x-uagents-address": self.env.target}
        result = await self.client.head("/submit", headers=headers)
        self.assertEqual(result.headers["x-uagents-status"], "ready")
        self.assertEqual((await self.client.head("/other")).status_code, 404)
        del os.environ["APP_SERVICE_URL"]
        self.assertEqual((await self.client.head("/submit")).status_code, 503)

    async def test_signed_round_trip(self):
        await self.check_round_trip(main.network.mailbox_endpoint)

    async def test_flockx_signed_round_trip(self):
        with self.assertLogs(main.logger, level="INFO") as logs:
            await self.check_round_trip("https://api.flockx.io/v2/chats/webhook/agent")
        self.assertIn("flockx ack HTTP 200", logs.output[0])
        self.assertIn("flockx reply HTTP 200", logs.output[1])
        self.assertNotIn(self.env.sender, str(logs.output))

    async def check_round_trip(self, endpoint):
        calls = []
        def handle(req):
            if req.method == "GET":
                return httpx.Response(200, json={"endpoints":[{"url":endpoint}]})
            if req.url.host == "app.test":
                self.assertEqual(req.url.path, "/binding/api/intelligence/query")
                self.assertEqual(req.headers["authorization"], "Bearer " + "s"*32)
                calls.append("query")
                return httpx.Response(200, json=sample())
            self.assertEqual(str(req.url), endpoint)
            reply = main.Envelope.model_validate_json(req.content)
            self.assertTrue(reply.verify())
            self.assertEqual(reply.session, self.env.session)
            self.assertEqual(reply.target, self.env.sender)
            calls.append(reply.schema_digest)
            return httpx.Response(200)
        with httpx_client(handle):
            result = await self.client.post("/submit", content=self.env.model_dump_json())
        self.assertEqual(result.status_code, 200)
        self.assertEqual(calls, [main.Model.build_schema_digest(main.ChatAcknowledgement),
                                 "query", main.Model.build_schema_digest(main.ChatMessage)])

    async def test_tampered_and_untrusted(self):
        with httpx_client(lambda req: httpx.Response(200,json={"endpoints":[{"url":"http://localhost/"}]})):
            result = await self.client.post("/submit", content=self.env.model_dump_json())
            self.assertEqual(result.status_code, 502)
        self.env.encode_payload("{}")
        result = await self.client.post("/submit", content=self.env.model_dump_json())
        self.assertEqual(result.status_code, 400)
