'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { evaluate, parsePolicy } = require('../nodes/GovAgent/policy');
const { GovAgent } = require('../nodes/GovAgent/GovAgent.node');

test('allowed tool passes', () => {
  const r = evaluate('lookup_invoice', { id: 'INV-1' });
  assert.equal(r.decision, 'allow');
  assert.equal(r.allowed, true);
});

test('high-risk tool is gated and IBAN redacted', () => {
  const r = evaluate('pay_invoice', { amount: 50, iban: 'FI21 1234 5600 0007 85' });
  assert.equal(r.decision, 'gate');
  assert.equal(r.requiresApproval, true);
  assert.ok(!JSON.stringify(r.arguments).includes('1234'));
});

test('blocked and unlisted tools are blocked', () => {
  assert.equal(evaluate('delete_ledger', {}).decision, 'block');
  assert.equal(evaluate('unknown_tool', {}).decision, 'block');
});

test('cost limit gates, hard limit blocks', () => {
  const policy = { allowedTools: ['buy'], highRiskTools: [], blockedTools: [], maxAmount: 100, hardMaxAmount: 500 };
  assert.equal(evaluate('buy', { amount: 50 }, policy).decision, 'allow');
  assert.equal(evaluate('buy', { amount: 150 }, policy).decision, 'gate');
  assert.equal(evaluate('buy', { amount: 900 }, policy).decision, 'block');
});

test('YAML policy subset parses', () => {
  const p = parsePolicy([
    'allowedTools:',
    '  - lookup_invoice',
    'highRiskTools: [pay_invoice]',
    'blockedTools:',
    '  - delete_ledger',
    'maxAmount: 250',
    'redactPii: true',
    'tools:',
    '  pay_invoice:',
    '    risk: high',
  ].join('\n'));
  assert.deepEqual(p.allowedTools, ['lookup_invoice']);
  assert.equal(p.maxAmount, 250);
  assert.equal(evaluate('pay_invoice', { amount: 10 }, p).decision, 'gate');
});

test('email and card redacted', () => {
  const r = evaluate('lookup_invoice', { note: 'mail a@b.com card 4111 1111 1111 1111' });
  assert.ok(!r.arguments.note.includes('a@b.com'));
  assert.ok(!r.arguments.note.includes('4111'));
});

test('node loads with embedded default and API option', () => {
  const node = new GovAgent();
  const mode = node.description.properties.find((p) => p.name === 'mode');
  assert.equal(mode.default, 'embedded');
  assert.deepEqual(mode.options.map((o) => o.value), ['embedded', 'api']);
});

test('simple allow/gate/block YAML works as documented', () => {
  const yaml = ['allow:', '  - lookup_invoice', 'gate:', '  - pay_invoice', 'block:', '  - delete_ledger'].join('\n');
  assert.equal(evaluate('lookup_invoice', { id: 'INV-1' }, yaml).decision, 'allow');
  const gated = evaluate('pay_invoice', { amount: 50, iban: 'FI21 1234 5600 0007 85' }, yaml);
  assert.equal(gated.decision, 'gate');
  assert.equal(gated.requiresApproval, true);
  assert.ok(!JSON.stringify(gated.arguments).includes('1234'));
  assert.equal(evaluate('delete_ledger', {}, yaml).decision, 'block');
});
