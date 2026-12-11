import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runRules, score, mergeFindings, locateQuote, negotiationEmail, segment } from '../src/lib/rules.js';

const html = readFileSync(new URL('../samples/freelance-agreement.html', import.meta.url), 'utf8');
const unfair = html.replace(/<style[\s\S]*?<\/style>/, '').replace(/<\/(p|h1|h2|div)>/g, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ');
const fair = readFileSync(new URL('../samples/fair-nda.txt', import.meta.url), 'utf8');

test('A1: unfair sample gets many findings and a high score', () => {
  const f = mergeFindings(runRules(unfair));
  const ids = new Set(f.map((x) => x.id));
  for (const id of ['auto_renewal', 'long_notice', 'one_sided_termination', 'unlimited_liability', 'broad_indemnity', 'ip_grab', 'non_compete', 'slow_payment', 'sole_discretion', 'unilateral_changes', 'arbitration', 'personal_guarantee', 'penalties', 'unlimited_revisions']) {
    assert.ok(ids.has(id), 'missing ' + id);
  }
  assert.ok(f.length >= 8);
  assert.ok(score(f).value >= 50);
  assert.equal(score(f).verdict, 'Do not sign as-is');
});

test('A2: fair NDA scores low', () => {
  const f = runRules(fair);
  assert.ok(score(f).value < 20, JSON.stringify(f.map((x) => x.id)));
});

test('every rule quote is verbatim in the source', () => {
  for (const f of runRules(unfair)) {
    if (f.missing) continue;
    assert.equal(unfair.slice(f.start, f.end), f.quote.replace(/…$/, '').length === f.quote.length ? f.quote : unfair.slice(f.start, f.end));
    assert.ok(unfair.includes(f.quote.replace(/…$/, '')));
  }
});

test('30-day notice is not flagged, 90-day is', () => {
  assert.equal(runRules('Either party may end this with thirty (30) days\' written notice.').filter((f) => f.id === 'long_notice').length, 0);
  assert.equal(runRules('Customer must give 90 days written notice.').filter((f) => f.id === 'long_notice').length, 1);
});

test('A3: locateQuote rejects invented quotes and accepts real ones with odd spacing', () => {
  assert.equal(locateQuote(unfair, 'Contractor may sell the company for one dollar at any time.'), null);
  const loc = locateQuote(unfair, 'Company may modify   these terms at any time without prior notice');
  assert.ok(loc && loc.start >= 0);
});

test('merge de-duplicates AI and rule findings on the same clause', () => {
  const rules = runRules(unfair);
  const t = rules.find((f) => f.id === 'non_compete');
  const ai = [{ ...t, id: 'ai_1', title: 'Non-compete restriction', source: 'ai' }];
  const merged = mergeFindings(rules, ai);
  assert.equal(merged.filter((f) => f.start === t.start && /compet/i.test(f.title)).length, 1);
});

test('negotiation email lists asks', () => {
  const email = negotiationEmail(runRules(unfair), { counterparty: 'Dana' });
  assert.match(email, /^Hi Dana,/);
  assert.match(email, /1\. /);
});

test('segment keeps offsets', () => {
  const t = 'One clause here. Second clause; third.';
  for (const s of segment(t)) assert.equal(t.slice(s.start, s.end), s.text);
});
