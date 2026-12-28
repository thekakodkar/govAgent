# n8n-nodes-govagent

Govern AI agent tool calls in n8n: **allow what is safe, gate what is risky,
block what is not authorized.**

## Install

1. In n8n, go to **Settings → Community Nodes → Install**.
2. Enter `n8n-nodes-govagent` and install it.
3. In a workflow, add the **govAgent** node before the tool/API step you want
   to govern.

npm: https://www.npmjs.com/package/n8n-nodes-govagent

## Embedded JS policy (default, no server)

**Embedded Policy (No Server)** is the default mode. The policy runs in
JavaScript inside the n8n node itself. You do **not** need to host govAgent,
run a server, or create an account to use it.

### 1. Paste a simple YAML policy

In the node's **Policy (JSON or YAML)** field, paste:

```yaml
allow:
  - lookup_invoice
gate:
  - pay_invoice
block:
  - delete_ledger
```

- `allow` tools run normally.
- `gate` tools need human approval first.
- `block` tools never run.
- Tools that are not listed at all are blocked.

JSON is also accepted, using `allowedTools`, `highRiskTools` and
`blockedTools`. Optional limits: `maxAmount` gates amounts above it,
`hardMaxAmount` blocks amounts above it, and `redactPii: true` redacts
IBAN, card, email, phone and SSN-like values in the returned arguments.

### 2. Set the tool and its arguments

Example:

- **Tool:** `pay_invoice`
- **Arguments JSON:**

```json
{"amount": 50, "iban": "FI21 1234 5600 0007 85"}
```

### 3. Check the decision

Expected output for the example above (key fields):

```json
{
  "decision": "gate",
  "allowed": false,
  "requiresApproval": true,
  "blocked": false,
  "tool": "pay_invoice",
  "arguments": {"amount": 50, "iban": "[REDACTED]"}
}
```

The payout does not run automatically: it is **gated for human approval**,
and the IBAN is redacted.

With the same YAML policy:

| Tool | Arguments | Decision |
| --- | --- | --- |
| `lookup_invoice` | `{"id": "INV-1"}` | `allow` |
| `pay_invoice` | `{"amount": 50, "iban": "FI21 1234 5600 0007 85"}` | `gate`, IBAN redacted |
| `delete_ledger` | `{}` | `block` |

Route on `decision` with an IF/Switch node after govAgent:
`allow` → run the tool, `gate` → human approval step, `block` → stop/alert.

## API mode (optional, hosted govAgent)

Set **Mode = govAgent API / Webhook** only if you host govAgent yourself and
want central policy, audit evidence and approval workflows across systems.
Point **govAgent URL** at your hosted govAgent. Existing workflows from
0.1.0: select API mode to keep the old behaviour.

**Embedded vs API:** embedded is the fastest way to start, with policy inside
n8n and no server. API mode is for teams that need one central govAgent
service governing many workflows and agents.

## Develop

```bash
npm test
npm pack --dry-run
```
