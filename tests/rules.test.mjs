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
  assert.equal(score(f).verdict, 'Please review these before signing');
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

// ---------- document type and fixed severity criteria ----------
import { detectDocType, classifyAIFinding, RULES as ALL_RULES } from '../src/lib/rules.js';
const tosHtml = readFileSync(new URL('../samples/sample-terms-of-service.html', import.meta.url), 'utf8');
const tos = tosHtml.replace(/<style[\s\S]*?<\/style>/, '').replace(/<\/(p|h1|h2)>/g, '\n').replace(/<[^>]+>/g, '');

test('doc type: terms of service vs contract', () => {
  assert.equal(detectDocType(tos), 'tos');
  assert.equal(detectDocType(unfair), 'contract');
  assert.equal(detectDocType(fair), 'contract');
});

test('terms of service: tos verdicts, no contract-only checks, no High for standard ToS clauses', () => {
  const f = runRules(tos, { docType: 'tos' });
  const ids = f.map((x) => x.id);
  assert.ok(ids.includes('account_termination') && ids.includes('content_license'), ids.join());
  assert.ok(!ids.includes('no_late_fee') && !ids.includes('no_liability_cap'));
  assert.equal(f.find((x) => x.id === 'unilateral_changes')?.severity, 'medium');
  assert.equal(f.find((x) => x.id === 'broad_indemnity')?.severity, 'medium');
  assert.ok(f.every((x) => x.severity !== 'high'), JSON.stringify(f.filter((x) => x.severity === 'high')));
  assert.match(score(f, 'tos').verdict, /Standard terms|Worth knowing|Please review these before agreeing/);
});

test('contract checks do not fire on terms of service and vice versa', () => {
  assert.ok(ALL_RULES.filter((r) => r.scope === 'tos').length >= 2);
  assert.equal(runRules(unfair, { docType: 'contract' }).filter((x) => x.id === 'account_termination' || x.id === 'content_license').length, 0);
});

test('AI cannot set severity: category decides, High needs matching wording', () => {
  const q = 'Contractor shall be liable for any and all losses, damages and costs arising from the Services, and such liability shall not be limited in amount.';
  assert.equal(classifyAIFinding({ quote: q, category: 'unlimited_liability', kind: 'risk', severity: 'low' }).severity, 'high');
  assert.equal(classifyAIFinding({ quote: 'The vendor will be responsible for issues.', category: 'unlimited_liability', kind: 'risk', severity: 'high' }).severity, 'medium');
  assert.equal(classifyAIFinding({ quote: 'Anything at all that looks odd in the agreement.', category: 'other', kind: 'risk', severity: 'high' }).severity, 'medium');
});

test('AI non-risks are dropped: definitions, protective clauses, boilerplate', () => {
  const drop = (quote, kind = 'risk') => classifyAIFinding({ quote, category: 'other', kind, severity: 'high' });
  assert.equal(drop('royalty-free, which means that there are no monetary fees for this licence'), null);
  assert.equal(drop('Your content remains yours, which means that you retain any intellectual property rights'), null);
  assert.equal(drop('If it turns out that a particular term is not valid or enforceable, this will not affect any other terms.'), null);
  assert.equal(drop('that software sometimes updates automatically on your device once a new version is available'), null);
  assert.equal(drop('Any ordinary sentence that the model says is boilerplate.', 'boilerplate'), null);
  assert.ok(drop('We may sell your personal data to advertisers without asking you.'));
});

test('merge: rule severity wins over an AI finding on the same clause', () => {
  const rules = runRules(unfair);
  const r = rules.find((x) => x.id === 'arbitration');
  const merged = mergeFindings(rules, [{ ...r, id: 'ai_0', title: 'Arbitration clause', severity: 'high', source: 'on-device AI' }]);
  const m = merged.filter((x) => x.start === r.start);
  assert.equal(m.length, 1);
  assert.equal(m[0].severity, 'medium');
  assert.equal(m[0].alsoFlaggedBy, 'on-device AI');
});

test('verdicts stay gentle: no alarmist wording anywhere', async () => {
  const { VERDICTS } = await import('../src/lib/rules.js');
  for (const v of Object.values(VERDICTS).flat()) assert.doesNotMatch(v, /do not|don't|never|danger|one-sided|refuse|walk away/i);
});
