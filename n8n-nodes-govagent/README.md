# n8n-nodes-govagent

Govern AI agent tool calls in n8n: **allow what is safe, gate what is risky,
block what is not authorized.**

## Install

n8n → Settings → Community Nodes → Install → `n8n-nodes-govagent`

## Embedded mode (default, no server)

Policy runs inside the node. No govAgent server, hosting, or account needed.
Set **Tool** and **Arguments JSON**; edit **Policy** if needed:

```json
{
  "allowedTools": ["lookup_invoice"],
  "highRiskTools": ["pay_invoice"],
  "blockedTools": ["delete_ledger"],
  "maxAmount": 1000,
  "hardMaxAmount": 10000,
  "redactPii": true
}
```

YAML subset is also accepted (`allowedTools:` block lists, inline `[a, b]`,
`maxAmount: 250`, per-tool `tools:` / `risk: high`).

Output per item: `decision` (`allow` | `gate` | `block`), `allowed`,
`requiresApproval`, `blocked`, `reasons`, and `arguments` with IBAN, card,
email, phone and SSN-like values redacted. Amounts (`amount`, `cost`,
`price`, `total`) above `maxAmount` are gated for human approval; above
`hardMaxAmount` they are blocked. Tools not on the allow-list are blocked.

Route on `decision` with an IF/Switch node: allow → run tool,
gate → human approval step, block → stop/alert.

## API mode

Set **Mode = govAgent API / Webhook** and point **govAgent URL** at a hosted
govAgent for central policy, audit evidence and approval workflows.
Existing workflows from 0.1.0: select API mode to keep the old behaviour.

## Develop

```bash
npm test
npm pack --dry-run
```
