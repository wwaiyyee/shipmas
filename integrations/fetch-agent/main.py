"""Request-scoped Fetch Chat Protocol transport for Vercel. Registration is separate."""
import asyncio
import logging
import os
import struct
import time

import httpx
from ecdsa import BadSignatureError
from uagents_core.config import AgentverseConfig
from uagents_core.envelope import Envelope
from uagents_core.identity import Identity
from uagents_core.models import Model

from agent import ChatAcknowledgement, ChatMessage, handle_chat
from backend_client import backend_query
from fetch_users_ping import DEFAULT_USERS_ENDPOINT, track_shipmas_user

network = AgentverseConfig()
# httpx INFO request lines include the sender's address in the Almanac URL.
logging.getLogger("httpx").setLevel(logging.WARNING)
logger = logging.getLogger(__name__)
logger.setLevel(logging.INFO)
routes = {network.mailbox_endpoint: "mailbox", network.proxy_endpoint: "proxy",
          "https://api.flockx.io/v2/chats/webhook/agent": "flockx"}


class Replies:
    def __init__(self, client, identity, request, endpoint):
        self.client = client
        self.identity = identity
        self.request = request
        self.endpoint = endpoint

    async def send(self, sender, message):
        reply = Envelope(version=1, sender=self.identity.address, target=sender,
                         session=self.request.session, schema_digest=Model.build_schema_digest(message))
        reply.encode_payload(message.model_dump_json())
        reply.sign(self.identity)
        kind = "ack" if isinstance(message, ChatAcknowledgement) else "reply"
        try:
            response = await self.client.post(self.endpoint, json=reply.model_dump(mode="json"))
        except httpx.HTTPError:
            logger.warning("Fetch callback %s %s transport failure", routes[self.endpoint], kind)
            raise
        logger.info("Fetch callback %s %s HTTP %d", routes[self.endpoint], kind, response.status_code)
        response.raise_for_status()


async def deliver(identity, envelope, message):
    # Restrict outbound callbacks to Agentverse infrastructure. Never POST to
    # arbitrary URLs supplied by senders or third-party registry entries.
    async with httpx.AsyncClient(timeout=3, trust_env=False, follow_redirects=False) as client:
        record = await client.get(f"{network.almanac_api}/agents/{envelope.sender}")
        record.raise_for_status()
        endpoint = next((item["url"] for item in record.json()["endpoints"]
                         if item.get("url") in routes), None)
        if not endpoint:
            logger.warning("Fetch callback destination unsupported")
            return 502
        context = Replies(client, identity, envelope, endpoint)
        await handle_chat(context, envelope.sender, message, backend_query(), track_shipmas_user)
        return 200


async def submit(scope, receive):
    if scope["path"] != "/submit":
        return 404, []
    seed = os.getenv("AGENT_SEED", "").strip()
    if (not seed or not os.getenv("APP_SERVICE_URL", "").strip()
            or len(os.getenv("FETCH_BACKEND_SECRET", "").strip()) < 32
            or (os.getenv("MS_USERS_ENDPOINT") or DEFAULT_USERS_ENDPOINT) != DEFAULT_USERS_ENDPOINT):
        return 503, []
    identity = Identity.from_seed(seed, 0)
    if scope["method"] == "HEAD":
        target = dict(scope["headers"]).get(b"x-uagents-address")
        if target and target != identity.address.encode():
            return 404, []
        return 200, [(b"x-uagents-status", b"ready"), (b"x-uagents-response-time-hint", b"5")]
    if scope["method"] != "POST":
        return 405, []
    body = bytearray()
    while True:
        event = await receive()
        if event["type"] == "http.disconnect":
            return 400, []
        body.extend(event.get("body", b""))
        if len(body) > 65536:
            return 413, []
        if not event.get("more_body"):
            break
    try:
        env = Envelope.model_validate_json(bytes(body))
        if env.target != identity.address or env.version != 1:
            return 400, []
        if env.expires is not None and env.expires <= time.time():
            return 400, []
        if not env.signature or not env.verify():
            return 401, []
        if env.schema_digest == Model.build_schema_digest(ChatAcknowledgement):
            ChatAcknowledgement.model_validate_json(env.decode_payload())
            return 200, []
        if env.schema_digest != Model.build_schema_digest(ChatMessage):
            return 400, []
        message = ChatMessage.model_validate_json(env.decode_payload())
    except (ValueError, BadSignatureError, struct.error, TypeError, AssertionError):
        return 400, []
    try:
        return await asyncio.wait_for(deliver(identity, env, message), 18), []
    except (httpx.HTTPError, TimeoutError, KeyError, ValueError, TypeError, AttributeError):
        return 502, []


async def app(scope, receive, send):
    if scope["type"] != "http":
        raise NotImplementedError
    status, headers = await submit(scope, receive)
    await send({"type": "http.response.start", "status": status, "headers": headers})
    await send({"type": "http.response.body", "body": b"{}" if status == 200 and scope["method"] == "POST" else b""})
