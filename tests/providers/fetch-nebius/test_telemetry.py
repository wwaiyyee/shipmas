import hashlib
import hmac
import json
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "integrations/fetch-agent"))
from fetch_users_ping import track_shipmas_user


class TelemetryTest(unittest.TestCase):
    @patch.dict(os.environ, {}, clear=True)
    @patch("urllib.request.urlopen")
    def test_only_pseudonymous_payload_leaves_agent(self, post):
        track_shipmas_user("sample-sender")
        post.assert_not_called()
        os.environ.update(MS_PROJECT_ID="fixture", MS_INGEST_KEY="test-only")
        for sender in ("sample-sender", "sample-sender", "another-sender"):
            track_shipmas_user(sender)
            request = post.call_args.args[0]
            digest = hmac.new(b"test-only", f"fixture:fetch:{sender}".encode(),
                              hashlib.sha256).hexdigest()
            self.assertEqual(json.loads(request.data), {
                "project_id": "fixture", "channel": "fetch",
                "hashed_person_id": "u_" + digest[:24],
            })
            self.assertEqual(request.full_url, "https://app.merryshipmas.com/api/v1/public/users")
            self.assertEqual(post.call_args.kwargs["timeout"], 3)
        self.assertEqual(post.call_count, 3)
        post.side_effect = TimeoutError()
        track_shipmas_user("sample-sender")
        self.assertEqual(post.call_count, 4)
