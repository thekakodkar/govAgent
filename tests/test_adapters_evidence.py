import asyncio
import json

from govagent.extensions.adapters import evidence_pack, langgraph_tool, n8n_webhook_handler
from govagent.extensions.mcp import GovernedMCPGateway
from govagent.hitl import HITLManager
from govagent.policy import Policy
from govagent.telemetry import TelemetryManager


class Approve:
    async def notify(self, request): return True
def make_gateway():
    policy=Policy({"metadata":{"agent_name":"t"},"registry_alignment":{"allowed_tools":["lookup"],"high_risk_tools":[]},"fiscal_governance":{"global_limits":{"daily_budget_usd":25}},"alignment":{"mission_statement":"lookup safely"}})
    return GovernedMCPGateway(policy=policy, telemetry=TelemetryManager(persist_jsonl=False), hitl_manager=HITLManager(adapter=Approve()))
def test_langgraph_and_n8n_and_evidence():
    gw=make_gateway()
    tool=langgraph_tool(gw,"lookup",lambda q: f"ok {q}")
    assert asyncio.run(tool.ainvoke({"q":"x"}))=="ok x"
    handler=n8n_webhook_handler(gw,{"lookup":lambda q: f"ok {q}"})
    assert asyncio.run(handler({"tool":"lookup","arguments":{"q":"y"}}))=={"ok":True,"result":"ok y"}
    pack=json.loads(evidence_pack([{"tool":"lookup","decision":"allowed"}]))
    assert "article_14_human_oversight" in pack["eu_ai_act_mapping"]
