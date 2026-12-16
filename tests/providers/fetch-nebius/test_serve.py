import os
import sys
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "integrations/fetch-agent"))
import serve


class LauncherTest(unittest.IsolatedAsyncioTestCase):
    @patch.dict(os.environ, dict(AGENT_NAME="Fixture", AGENT_SEED="fixture",
                                 PORT="8080"), clear=True)
    def test_host_domain_and_explicit_endpoint(self):
        with self.assertRaises(ValueError):
            serve.settings()
        os.environ["RAILWAY_PUBLIC_DOMAIN"] = "fixture.up.railway.app"
        self.assertEqual(serve.settings(), ("https://fixture.up.railway.app/submit", 8080))
        os.environ["RAILWAY_PUBLIC_DOMAIN"] = "bad.example.com/path"
        with self.assertRaises(ValueError):
            serve.settings()
        os.environ["AGENT_ENDPOINT"] = "https://agent.example.com/submit"
        self.assertEqual(serve.settings(), ("https://agent.example.com/submit", 8080))

    async def test_counter_is_optional_before_provisioning(self):
        base = dict(AGENT_NAME="Fixture", AGENT_SEED="fixture",
                    AGENT_ENDPOINT="https://agent.example.com/submit")
        for extra in ({}, {"MS_PROJECT_ID": "fixture"}, {"MS_INGEST_KEY": "private"},
                      {"MS_PROJECT_ID": " ", "MS_INGEST_KEY": "private"}):
            with self.subTest(keys=list(extra)), patch.dict(os.environ, base | extra, clear=True), \
                    patch.object(serve, "build_agent") as build, self.assertLogs("serve") as logs:
                build.return_value.run_async = AsyncMock()
                await serve.main()
                self.assertIsNone(build.call_args.kwargs["track"])
                build.return_value.run_async.assert_awaited_once()
                self.assertIn("telemetry disabled", logs.output[0])
                self.assertNotIn("private", logs.output[0])

    @patch.dict(os.environ, dict(AGENT_NAME="Fixture", AGENT_SEED="fixture",
                                 MS_PROJECT_ID="fixture", MS_INGEST_KEY="fixture",
                                 AGENT_ENDPOINT="https://agent.example.com/submit",
                                 PORT="8080"), clear=True)
    async def test_public_startup(self):
        with patch.object(serve, "build_agent") as build:
            build.return_value.run_async = AsyncMock()
            await serve.main()
            self.assertIs(build.call_args.kwargs["track"], serve.track_shipmas_user)
            self.assertEqual(build.call_args.kwargs["port"], 8080)
            build.return_value.run_async.assert_awaited_once()
            for key, value in [
                ("AGENT_SEED", ""), ("MS_USERS_ENDPOINT", "https://example.com"),
                ("AGENT_ENDPOINT", "http://localhost:8000/submit"),
                ("AGENT_ENDPOINT", "https://agent.example.com/"),
                ("AGENT_ENDPOINT", "https://agent.example.com/submit?secret=test"),
            ]:
                with patch.dict(os.environ, {key: value}), self.assertRaises(ValueError):
                    await serve.main()
            build.assert_called_once()
