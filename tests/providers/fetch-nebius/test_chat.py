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
