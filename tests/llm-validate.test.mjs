import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../src/llm/validate.js';

const DOC = 'This agreement will automatically renew for successive one-year terms unless you cancel in writing.';
const good = {
  summary: 'A yearly agreement that renews itself.',
  clauses: [{
    quote: 'This agreement will automatically renew for successive one-year terms',
    risk: 'medium',
    explanation: 'You keep paying unless you remember to cancel.',
    suggested_rewrite: 'The agreement renews only if both parties confirm in writing.',
  }],
};
const changed = (fn) => { const c = structuredClone(good); fn(c); return JSON.stringify(c); };

test('llm: accepts a valid reply', () => {
  assert.equal(validate(JSON.stringify(good), DOC).ok, true);
});
test('llm: rejects text that is not JSON', () => {
  assert.equal(validate('Here are the risky clauses: ...', DOC).ok, false);
});
test('llm: rejects a missing summary', () => {
  assert.equal(validate(changed((c) => { delete c.summary; }), DOC).ok, false);
});
test('llm: rejects a risk level that is not allowed', () => {
  const v = validate(changed((c) => { c.clauses[0].risk = 'critical'; }), DOC);
  assert.equal(v.ok, false);
  assert.match(v.errors.join(' '), /risk/);
});
test('llm: rejects a quote that is not in the document', () => {
  assert.equal(validate(changed((c) => { c.clauses[0].quote = 'You must pay a cancellation fee of $500'; }), DOC).ok, false);
});
test('llm: removes <think> text and code fences before parsing', () => {
  assert.equal(validate('<think>hmm</think>```json\n' + JSON.stringify(good) + '\n```', DOC).ok, true);
});
