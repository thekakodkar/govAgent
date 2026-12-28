'use strict';

// Embedded govAgent policy engine: zero dependencies, no server required.
// Policy may be JSON or the documented YAML subset (see README).

const DEFAULT_POLICY = {
  allowedTools: ['lookup_invoice', 'get_invoice', 'search', 'read_record'],
  highRiskTools: ['pay_invoice', 'authorize_payout', 'send_payment'],
  blockedTools: ['delete_ledger', 'delete_record', 'drop_table'],
  maxAmount: 1000,
  hardMaxAmount: null,
  redactPii: true,
};

function parseScalar(raw) {
  const v = String(raw).trim();
  if (v === '' || v === '~' || v.toLowerCase() === 'null') return null;
  if (v.toLowerCase() === 'true') return true;
  if (v.toLowerCase() === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    return v.slice(1, -1);
  }
  if (v.startsWith('[') && v.endsWith(']')) {
    const inner = v.slice(1, -1).trim();
    return inner ? inner.split(',').map((s) => parseScalar(s)) : [];
  }
  if (v.startsWith('{') && v.endsWith('}')) {
    const out = {};
    const inner = v.slice(1, -1).trim();
    if (inner) {
      for (const part of inner.split(',')) {
        const i = part.indexOf(':');
        if (i > 0) out[part.slice(0, i).trim()] = parseScalar(part.slice(i + 1));
      }
    }
    return out;
  }
  return v;
}

// Minimal YAML subset: top-level keys, block lists ("- item"),
// one level of nested maps (tools: / pay_invoice: / risk: high),
// inline lists/maps, scalars, comments. Not a general YAML parser.
function parseYamlSubset(text) {
  const root = {};
  let currentKey = null;
  let currentTool = null;
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.replace(/\s+#.*$/, '');
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const indent = line.length - line.trimStart().length;
    const trimmed = line.trim();
    if (indent === 0) {
      const i = trimmed.indexOf(':');
      if (i < 0) throw new Error(`Invalid policy line: ${trimmed}`);
      currentKey = trimmed.slice(0, i).trim();
      currentTool = null;
      const rest = trimmed.slice(i + 1).trim();
      root[currentKey] = rest ? parseScalar(rest) : null;
    } else if (trimmed.startsWith('- ')) {
      if (!currentKey) throw new Error(`Policy list item without a key: ${trimmed}`);
      if (!Array.isArray(root[currentKey])) root[currentKey] = [];
      root[currentKey].push(parseScalar(trimmed.slice(2)));
    } else {
      const i = trimmed.indexOf(':');
      if (i < 0 || !currentKey) throw new Error(`Invalid policy line: ${trimmed}`);
      const key = trimmed.slice(0, i).trim();
      const rest = trimmed.slice(i + 1).trim();
      if (root[currentKey] === null || typeof root[currentKey] !== 'object' || Array.isArray(root[currentKey])) {
        root[currentKey] = {};
      }
      if (indent <= 2 && rest === '') {
        currentTool = key;
        root[currentKey][key] = {};
      } else if (currentTool && indent > 2) {
        root[currentKey][currentTool][key] = parseScalar(rest);
      } else {
        root[currentKey][key] = parseScalar(rest);
      }
    }
  }
  return root;
}

function parsePolicy(input) {
  if (input === undefined || input === null || input === '') return normalizePolicy({});
  if (typeof input === 'object') return normalizePolicy(input);
  const text = String(input).trim();
  if (!text) return normalizePolicy({});
  if (text.startsWith('{')) return normalizePolicy(JSON.parse(text));
  return normalizePolicy(parseYamlSubset(text));
}

function asList(v) {
  if (v === undefined || v === null) return undefined;
  return (Array.isArray(v) ? v : [v]).map((x) => String(x));
}

function normalizePolicy(p) {
  const out = { ...DEFAULT_POLICY, ...p };
  out.allowedTools = asList(p.allowedTools ?? p.allow ?? p.allowList ?? p.allowed_tools) ?? DEFAULT_POLICY.allowedTools;
  out.highRiskTools = asList(p.highRiskTools ?? p.gate ?? p.high_risk_tools) ?? DEFAULT_POLICY.highRiskTools;
  out.blockedTools = asList(p.blockedTools ?? p.block ?? p.blocked_tools) ?? DEFAULT_POLICY.blockedTools;
  out.maxAmount = p.maxAmount ?? p.max_amount ?? DEFAULT_POLICY.maxAmount;
  out.hardMaxAmount = p.hardMaxAmount ?? p.hard_max_amount ?? null;
  out.redactPii = p.redactPii ?? p.redact_pii ?? true;
  out.tools = p.tools && typeof p.tools === 'object' ? p.tools : {};
  return out;
}

const REDACTIONS = [
  [/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,3})?\b/g, '[REDACTED_IBAN]'],
  [/\b\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{4}\b/g, '[REDACTED_CARD]'],
  [/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[REDACTED_EMAIL]'],
  [/\b\d{3}-\d{2}-\d{4}\b/g, '[REDACTED_SSN]'],
  [/(\+?\d[\d ]{7,}\d)/g, '[REDACTED_PHONE]'],
];

function redact(value) {
  if (typeof value === 'string') {
    let out = value;
    for (const [re, label] of REDACTIONS) out = out.replace(re, label);
    return out;
  }
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = /iban|card|password|secret|token|ssn/i.test(k) && typeof v === 'string'
        ? '[REDACTED]'
        : redact(v);
    }
    return out;
  }
  return value;
}

function findAmount(args) {
  if (!args || typeof args !== 'object') return null;
  for (const key of ['amount', 'cost', 'price', 'total', 'value']) {
    const v = Number(args[key]);
    if (args[key] !== undefined && Number.isFinite(v)) return v;
  }
  return null;
}

function evaluate(tool, args, policyInput) {
  const policy = parsePolicy(policyInput);
  const reasons = [];
  const toolCfg = policy.tools[tool] || {};
  const amount = findAmount(args);
  const maxAmount = toolCfg.maxAmount ?? toolCfg.max_amount ?? policy.maxAmount;
  const hardMax = toolCfg.hardMaxAmount ?? toolCfg.hard_max_amount ?? policy.hardMaxAmount;

  let decision = 'allow';
  if (policy.blockedTools.includes(tool) || toolCfg.blocked === true) {
    decision = 'block';
    reasons.push(`Tool "${tool}" is on the blocked list.`);
  } else if (policy.allowedTools.length && !policy.allowedTools.includes(tool)
    && !policy.highRiskTools.includes(tool) && !policy.tools[tool]) {
    decision = 'block';
    reasons.push(`Tool "${tool}" is not on the allow-list.`);
  } else {
    if (amount !== null && hardMax !== null && hardMax !== undefined && amount > Number(hardMax)) {
      decision = 'block';
      reasons.push(`Amount ${amount} exceeds hard limit ${hardMax}.`);
    } else if (policy.highRiskTools.includes(tool) || toolCfg.risk === 'high' || toolCfg.requiresApproval === true) {
      decision = 'gate';
      reasons.push(`Tool "${tool}" is high-risk and requires human approval.`);
    }
    if (decision !== 'block' && amount !== null && maxAmount !== null
      && maxAmount !== undefined && amount > Number(maxAmount)) {
      decision = 'gate';
      reasons.push(`Amount ${amount} exceeds limit ${maxAmount}; human approval required.`);
    }
    if (decision === 'allow') reasons.push(`Tool "${tool}" is allowed by policy.`);
  }

  return {
    decision,
    allowed: decision === 'allow',
    requiresApproval: decision === 'gate',
    blocked: decision === 'block',
    tool,
    amount,
    reasons,
    arguments: policy.redactPii ? redact(args || {}) : (args || {}),
    mode: 'embedded',
    engine: 'govagent-embedded-js',
  };
}

module.exports = { DEFAULT_POLICY, parsePolicy, parseYamlSubset, redact, evaluate };
