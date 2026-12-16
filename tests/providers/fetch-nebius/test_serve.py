import os
import sys
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "integrations/fetch-agent"))
import serve


class LauncherTest(unittest.IsolatedAsyncioTestCase):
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
                ("MS_INGEST_KEY", ""), ("MS_USERS_ENDPOINT", "https://example.com"),
                ("AGENT_ENDPOINT", "http://localhost:8000/submit"),
                ("AGENT_ENDPOINT", "https://agent.example.com/"),
                ("AGENT_ENDPOINT", "https://agent.example.com/submit?secret=test"),
            ]:
                with patch.dict(os.environ, {key: value}), self.assertRaises(ValueError):
                    await serve.main()
            build.assert_called_once()
