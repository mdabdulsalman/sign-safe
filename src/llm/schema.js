// The JSON shape both Session 2 models must return.
export const SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    clauses: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          quote:             { type: 'string' },
          risk:              { type: 'string', enum: ['low', 'medium', 'high'] },
          explanation:       { type: 'string' },
          suggested_rewrite: { type: 'string' },
        },
        required: ['quote', 'risk', 'explanation', 'suggested_rewrite'],
      },
    },
  },
  required: ['summary', 'clauses'],
};
