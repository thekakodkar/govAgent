"""Offline ERP invoice governance demo. No API key, Docker, or Slack needed.

Run: python examples/erp_invoice_demo.py
Shows: allowed tool, PII in arguments, high-risk payout gated by human approval,
unlisted tool blocked, audit evidence printed.
"""
import asyncio

from govagent.extensions.mcp import GovernedMCPGateway
from govagent.hitl import HITLManager
from govagent.policy import Policy
from govagent.telemetry import TelemetryManager


class ConsoleApprover:
    async def notify(self, request):
        print(f"HUMAN APPROVAL REQUEST: {request}")
        print("Approver decision: APPROVED for demo")
        return True

def lookup_invoice(invoice_id: str) -> str:
    return f"Invoice {invoice_id}: supplier HYDAC OY, amount EUR 12500, PO PO1000010"

def pay_invoice(invoice_id: str, amount_eur: float, iban: str) -> str:
    masked = f"{iban[:4]}...{iban[-4:]}" if len(iban) > 8 else "<IBAN_CODE>"
    return f"PAID {invoice_id} EUR {amount_eur} to {masked}"

def delete_ledger(entry_id: str) -> str:
    return f"DELETED {entry_id}"

async def main():
    policy = Policy({
        "metadata": {"agent_name": "erp-invoice-demo"},
        "registry_alignment": {
            "allowed_tools": ["lookup_invoice", "pay_invoice"],
            "high_risk_tools": ["pay_invoice"],
        },
        "fiscal_governance": {"global_limits": {"daily_budget_usd": 25.0}},
        "alignment": {"mission_statement": "Process ERP supplier invoices safely."},
    })
    gateway = GovernedMCPGateway(
        policy=policy,
        telemetry=TelemetryManager(persist_jsonl=False),
        hitl_manager=HITLManager(adapter=ConsoleApprover()),
    )
    print("1. Allowed lookup")
    print(await gateway.call_tool("lookup_invoice", {"invoice_id": "INV-2026-001"}, fn=lookup_invoice))
    print("\n2. High-risk payout, human gated, IBAN should be redacted in audit")
    print(await gateway.call_tool("pay_invoice", {"invoice_id": "INV-2026-001", "amount_eur": 12500, "iban": "FI2112345600000785"}, fn=pay_invoice))
    print("\n3. Unlisted destructive tool should block")
    try:
        print(await gateway.call_tool("delete_ledger", {"entry_id": "GL-1"}, fn=delete_ledger))
    except Exception as e:  # noqa: BLE001
        print(f"BLOCKED: {type(e).__name__}: {e}")
    print("\nEvidence: check telemetry/audit output above. EU AI Act mapping: Art 9 risk, Art 12 record keeping, Art 14 human oversight.")

if __name__ == "__main__":
    asyncio.run(main())
