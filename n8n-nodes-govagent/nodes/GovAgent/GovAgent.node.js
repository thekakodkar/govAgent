'use strict';

const { evaluate, DEFAULT_POLICY } = require('./policy');

const DEFAULT_POLICY_JSON = JSON.stringify(DEFAULT_POLICY, null, 2);

class GovAgent {
  constructor() {
    this.description = {
      displayName: 'govAgent',
      name: 'govAgent',
      group: ['transform'],
      version: 1,
      description: 'Govern a tool call with govAgent: embedded policy (no server) or govAgent API',
      defaults: { name: 'govAgent' },
      inputs: ['main'],
      outputs: ['main'],
      properties: [
        {
          displayName: 'Mode',
          name: 'mode',
          type: 'options',
          options: [
            { name: 'Embedded Policy (No Server)', value: 'embedded' },
            { name: 'govAgent API / Webhook', value: 'api' },
          ],
          default: 'embedded',
          description: 'Embedded runs allow/gate/block, allow-list, PII redaction and cost limits inside n8n. API mode calls a hosted govAgent.',
        },
        {
          displayName: 'Policy (JSON or YAML)',
          name: 'policy',
          type: 'string',
          typeOptions: { rows: 12 },
          default: DEFAULT_POLICY_JSON,
          displayOptions: { show: { mode: ['embedded'] } },
          description: 'Paste simple YAML (allow / gate / block) or JSON (allowedTools / highRiskTools / blockedTools). Optional: maxAmount gates above, hardMaxAmount blocks above, redactPii.',
        },
        {
          displayName: 'govAgent URL',
          name: 'url',
          type: 'string',
          default: 'http://localhost:8000/govern',
          required: true,
          displayOptions: { show: { mode: ['api'] } },
        },
        { displayName: 'Tool', name: 'tool', type: 'string', default: 'pay_invoice', required: true },
        { displayName: 'Arguments JSON', name: 'arguments', type: 'json', default: '{}' },
      ],
    };
  }

  async execute() {
    const items = this.getInputData();
    const out = [];
    for (let i = 0; i < items.length; i++) {
      try {
        const mode = this.getNodeParameter('mode', i, 'embedded');
        const tool = this.getNodeParameter('tool', i);
        let args = this.getNodeParameter('arguments', i);
        if (typeof args === 'string') args = JSON.parse(args || '{}');
        let result;
        if (mode === 'api') {
          const url = this.getNodeParameter('url', i);
          result = await this.helpers.httpRequest({
            method: 'POST', url, body: { tool, arguments: args }, json: true,
          });
        } else {
          const policy = this.getNodeParameter('policy', i, DEFAULT_POLICY_JSON);
          result = evaluate(tool, args, policy);
        }
        out.push({ json: result, pairedItem: { item: i } });
      } catch (error) {
        if (this.continueOnFail()) {
          out.push({ json: { error: error.message }, pairedItem: { item: i } });
        } else {
          throw error;
        }
      }
    }
    return [out];
  }
}

module.exports = { GovAgent };
