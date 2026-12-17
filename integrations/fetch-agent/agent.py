"""Fetch Chat Protocol handler. Only the public launcher enables telemetry."""
from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from datetime import datetime, timezone
from uuid import uuid4

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from uagents import Agent, Context
from uagents_core.contrib.protocols.chat import (
    ChatAcknowledgement, ChatMessage, TextContent, chat_protocol_spec,
)

Query = Callable[[str], Awaitable[str]]


async def handle_chat(ctx: Context, sender: str, msg: ChatMessage, query: Query,
                      track: Callable[[str], None] | None = None) -> None:
    await ctx.send(sender, ChatAcknowledgement(
        timestamp=datetime.now(timezone.utc), acknowledged_msg_id=msg.msg_id,
    ))
    question = " ".join(
        part.text for part in msg.content if isinstance(part, TextContent)
    ).strip()
    if not question or len(question) > 1000:
        reply = "Please send a queue question of 1–1000 characters."
    else:
        if track is not None:
            track(sender)
        try:
            reply = await asyncio.wait_for(query(question), timeout=12)
            if not isinstance(reply, str) or not reply.strip():
                raise ValueError("Empty queue response")
        except (OSError, TimeoutError, ValueError):
            reply = "Queue reports are unavailable. Please try again later."
    await ctx.send(sender, ChatMessage(
        timestamp=datetime.now(timezone.utc), msg_id=uuid4(),
        content=[TextContent(type="text", text=reply)],
    ))


def build_agent(name: str, seed: str, query: Query, *,
                endpoint: str | None = None, port: int = 8000,
                track: Callable[[str], None] | None = None) -> Agent:
    from uagents import Agent, Context, Protocol

    if not name.strip() or not seed.strip():
        raise ValueError("AGENT_NAME and AGENT_SEED are required")
    agent = Agent(name=name, seed=seed, endpoint=endpoint, port=port,
                  loop=asyncio.get_running_loop(),
                  enable_agent_inspector=False, publish_agent_details=False,
                  report_events=False)
    chat = Protocol(spec=chat_protocol_spec)

    @chat.on_message(ChatMessage)
    async def receive(ctx: Context, sender: str, msg: ChatMessage):
        await handle_chat(ctx, sender, msg, query, track)

    @chat.on_message(ChatAcknowledgement)
    async def acknowledge(ctx: Context, sender: str, msg: ChatAcknowledgement):
        # Receipts require no response.
        return None

    agent.include(chat, publish_manifest=endpoint is not None)
    return agent
