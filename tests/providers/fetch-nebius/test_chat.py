import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import AsyncMock
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "integrations/fetch-agent"))
from agent import ChatAcknowledgement, ChatMessage, TextContent, handle_chat


class ChatTest(unittest.IsolatedAsyncioTestCase):
    async def test_receipt_precedes_lookup_and_failures_never_show_fixture(self):
        sample = "[Sample] Two reports: 8–10. Presence unverified."
        for question, result in [
            ("Queue at demo café?", sample), (" ", None), ("x" * 1001, None),
            ("Queue?", TimeoutError("private")), ("Queue?", ConnectionError("private")),
            ("Queue?", ""), ("Queue?", {"private": True}),
        ]:
            with self.subTest(question=question, result=result):
                ctx = AsyncMock()
                msg = ChatMessage(timestamp=datetime.now(timezone.utc), msg_id=uuid4(),
                                  content=[TextContent(type="text", text=question)])

                async def lookup(text):
                    self.assertEqual(ctx.send.await_count, 1)
                    self.assertEqual(text, question)
                    if isinstance(result, Exception):
                        raise result
                    return result

                query = AsyncMock(side_effect=lookup)
                await handle_chat(ctx, "test-sender", msg, query)
                first, last = ctx.send.await_args_list
                self.assertIsInstance(first.args[1], ChatAcknowledgement)
                self.assertEqual(first.args[1].acknowledged_msg_id, msg.msg_id)
                self.assertEqual(last.args[0], "test-sender")
                reply = last.args[1].content[0].text
                if result is None:
                    query.assert_not_awaited()
                    self.assertIn("queue question", reply)
                elif result == sample:
                    self.assertEqual(reply, sample)
                else:
                    self.assertIn("unavailable", reply)
                    self.assertNotIn("private", reply)
                    self.assertNotIn(sample, reply)


class LiveHandlerTest(unittest.IsolatedAsyncioTestCase):
    async def test_valid_text_only_with_official_background_tracker(self):
        import asyncio
        import json
        import os
        from unittest.mock import patch
        from fetch_users_ping import track_shipmas_user

        ctx = AsyncMock()
        query = AsyncMock(return_value="No recent reports.")
        with patch.dict(os.environ, {"MS_PROJECT_ID": "fixture", "MS_INGEST_KEY": "fixture-key"},
                        clear=True), patch("urllib.request.urlopen") as post:
            for text in (" ", "a" * 1001, "Queue at demo café?"):
                msg = ChatMessage(timestamp=datetime.now(timezone.utc), msg_id=uuid4(),
                                  content=[TextContent(type="text", text=text)])
                await handle_chat(ctx, "fixture-sender", msg, query, track_shipmas_user)
            await asyncio.get_running_loop().shutdown_default_executor()
            post.assert_called_once()
            request = post.call_args.args[0]
            self.assertNotIn(b"fixture-sender", request.data)
            self.assertNotIn(b"demo", request.data)
            self.assertRegex(json.loads(request.data)["hashed_person_id"], r"^u_[0-9a-f]{24}$")
            query.assert_awaited_once_with("Queue at demo café?")
