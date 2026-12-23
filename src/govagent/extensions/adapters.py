"""Framework adapters: LangGraph, n8n, generic callable. No hard deps."""
from __future__ import annotations

import json
from collections.abc import Callable
from typing import Any

from govagent.extensions.mcp import GovernedMCPGateway


class GovernedTool:
    """Wrap any callable so LangGraph/n8n/custom agents get govAgent rails."""
    def __init__(self, gateway: GovernedMCPGateway, name: str, fn: Callable[..., Any]):
        self.gateway, self.name, self.fn = gateway, name, fn
    async def ainvoke(self, arguments: dict[str, Any] | None = None):
        return await self.gateway.call_tool(self.name, arguments or {}, fn=self.fn)
    def invoke(self, arguments: dict[str, Any] | None = None):
        import asyncio
        return asyncio.run(self.ainvoke(arguments))

def langgraph_tool(gateway, name, fn):
    """Return object with name/invoke/ainvoke compatible with LangGraph tool nodes."""
    tool = GovernedTool(gateway, name, fn)
    tool.name = name  # type: ignore[attr-defined]
    return tool

def n8n_webhook_handler(gateway, tools: dict[str, Callable[..., Any]]):
    """Return async handler for n8n HTTP/webhook payloads {tool, arguments}."""
    async def handler(payload: dict[str, Any]):
        name = payload.get("tool")
        if name not in tools:
            return {"ok": False, "error": f"unknown tool {name}"}
        result = await gateway.call_tool(name, payload.get("arguments") or {}, fn=tools[name])
        return {"ok": True, "result": result}
    return handler

def evidence_pack(events: list[dict[str, Any]], policy_name: str = "govagent") -> str:
    """Human readable EU AI Act evidence pack as JSON string."""
    pack = {
        "policy": policy_name,
        "eu_ai_act_mapping": {"article_9_risk": "allow-list + high-risk gating", "article_12_record_keeping": "telemetry events below", "article_14_human_oversight": "HITL approval for high-risk tools"},
        "events": events,
    }
    return json.dumps(pack, indent=2, default=str)
