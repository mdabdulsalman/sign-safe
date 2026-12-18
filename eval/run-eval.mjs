// Runs the 10-document baseline through both System Model options and writes RESULTS.md.
// Usage:  npm run eval              both models
//         npm run eval -- gemini    one model (results are kept and merged)
//         npm run eval -- report    rebuild RESULTS.md from saved results (e.g. after updating PRICES)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { MODELS, PRICES } from '../config.js';

const ROOT = new URL('..', import.meta.url);
const path = (p) => new URL(p, ROOT);
const cases = JSON.parse(readFileSync(path('eval/expected.json'), 'utf8'));
const norm = (s) => String(s).toLowerCase().replace(/\s+/g, ' ');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Pause between documents to stay inside free-tier limits.
const PAUSE_MS = { gemini: 5000, groq: 65000 };
const LABEL = { gemini: 'Google Gemini', groq: 'Groq' };
const isRateLimit = (r) => !r.ok && (r.errors || []).some((e) => /429|rate limit|too large|tokens per minute/i.test(e));

// A document passes when every expected phrase appears in a flagged clause.
// The fair document (empty list) passes when nothing is flagged high.
function passed(r, c) {
  if (!r.ok) return false;
  const quotes = r.data.clauses.map((x) => norm(x.quote));
  if (c.expect.length === 0) return !r.data.clauses.some((x) => x.risk === 'high');
  return c.expect.every((p) => quotes.some((q) => q.includes(norm(p))));
}

async function runModel(provider) {
  const { analyse } = await import('../src/llm/run.js');
  const rows = [];
  console.log(`\n=== ${LABEL[provider]} (${MODELS[provider]}) ===`);
  for (const [i, c] of cases.entries()) {
    const text = readFileSync(path('eval/docs/' + c.file), 'utf8');
    let r = await analyse(provider, text);
    if (isRateLimit(r)) { // a provider limit, not a model mistake: wait and try this document once more
      console.log(`  ${c.file}: rate limited, waiting 65 s and trying again…`);
      await sleep(65000);
      r = await analyse(provider, text);
    }
    const row = {
      file: c.file, type: c.type, ok: r.ok, attempts: r.attempts, success: passed(r, c),
      flagged: r.ok ? r.data.clauses.length : 0, expected: c.expect.length,
      latencyMs: r.latencyMs, tokensIn: r.tokens.in, tokensOut: r.tokens.out, hiccups: r.hiccups || 0,
      errors: r.errors || [],
    };
    rows.push(row);
    console.log(`  ${c.file}: ${row.success ? 'PASS' : 'FAIL'} · JSON ${row.ok ? (row.attempts === 1 ? 'first try' : 'after retry') : 'failed'} · ${(row.latencyMs / 1000).toFixed(1)} s · ${row.flagged} flagged${row.ok ? '' : ' · ' + row.errors.join('; ').slice(0, 160)}`);
    if (i < cases.length - 1) await sleep(PAUSE_MS[provider]);
  }
  return { provider, model: MODELS[provider], ranAt: new Date().toISOString(), rows };
}

// Cost is worked out from the saved token counts and the current PRICES in config.js.
const cost = (m, x) => { const p = PRICES[m.provider] || { in: 0, out: 0 }; return (x.tokensIn * p.in + x.tokensOut * p.out) / 1e6; };
const name = (m) => `${LABEL[m.provider]} · \`${m.model}\``;

function summaryRow(m) {
  const n = m.rows.length;
  const avg = (f) => m.rows.reduce((s, x) => s + f(x), 0) / n;
  const first = m.rows.filter((x) => x.ok && x.attempts === 1).length;
  const valid = m.rows.filter((x) => x.ok).length;
  return `| ${name(m)} | ${m.rows.filter((x) => x.success).length}/${n} | ${first}/${n} first try · ${valid}/${n} after retry | ${(avg((x) => x.latencyMs) / 1000).toFixed(2)} s | $0 free tier · $${avg((x) => cost(m, x)).toFixed(5)} at paid price | ${Math.round(avg((x) => x.tokensIn))} / ${Math.round(avg((x) => x.tokensOut))} |`;
}

function detailRows(m) {
  return m.rows.map((x) => `| ${LABEL[m.provider]} | ${x.file} | ${x.type} | ${x.success ? '✅' : '❌'} | ${x.ok ? (x.attempts === 1 ? 'first try' : 'after retry') : 'failed'}${x.hiccups ? ` (${x.hiccups} resend${x.hiccups > 1 ? 's' : ''}: provider busy)` : ''} | ${x.flagged} (expected ${x.expected}) | ${(x.latencyMs / 1000).toFixed(2)} | ${x.tokensIn} / ${x.tokensOut} | $${cost(m, x).toFixed(5)} |`).join('\n');
}

// Keep notes you have written in RESULTS.md when the report is rebuilt.
const PLACEHOLDER = '_Write 3–5 lines here: which model caught more clauses, which was faster, how often the retry rescued a reply, and that Gemini had the schema enforced by the API while the Groq model had it only in the prompt._';
function existingNotes() {
  if (!existsSync(path('RESULTS.md'))) return PLACEHOLDER;
  const old = readFileSync(path('RESULTS.md'), 'utf8');
  const i = old.indexOf('## Notes');
  const notes = i < 0 ? '' : old.slice(i + '## Notes'.length).trim();
  return notes || PLACEHOLDER;
}

function writeReport(saved) {
  const models = ['gemini', 'groq'].filter((p) => saved[p]).map((p) => saved[p]);
  const day = models.map((m) => m.ranAt.slice(0, 10)).sort().pop();
  const md = `# Sign-Safe System Model: baseline results

Run on ${day} · ${cases.length} documents in [\`eval/docs/\`](eval/docs/) · answer key [\`eval/expected.json\`](eval/expected.json) · temperature 0 · free tier for both models · raw numbers in [\`eval/results.json\`](eval/results.json).

**How each column is measured**
- **Success:** every planted risky clause was flagged (its expected phrase appears in a flagged quote). For the fair NDA (doc10), success means nothing was flagged high.
- **Valid JSON:** the reply passed [\`src/llm/validate.js\`](src/llm/validate.js) (valid JSON, required fields, allowed risk values, quotes copied word for word), on the first try or after one retry with the errors.
- **Latency:** seconds from sending the request to a complete, validated reply (includes the retry if there was one).
- **Resends:** if the provider was busy or cut the stream off mid-reply, the same request is sent again once. That is a provider problem, not a JSON mistake, so it does not use up the validation retry. Resends are shown in the per-document table.
- **Cost:** tokens in and out × the model's paid price. Actual cost was $0 on the free tier.

## Summary

| Model | Success | Valid JSON | Avg latency | Cost per run | Avg tokens in / out |
|---|---|---|---|---|---|
${models.map(summaryRow).join('\n')}

## Per document

| Model | Doc | Type | Success | Valid JSON | Clauses flagged | Latency (s) | Tokens in / out | Cost (paid price) |
|---|---|---|---|---|---|---|---|---|
${models.map(detailRows).join('\n')}

## Notes

${existingNotes()}
`;
  writeFileSync(path('RESULTS.md'), md);
}

// ---- run ----
const arg = process.argv[2];
const store = path('eval/results.json');
const saved = existsSync(store) ? JSON.parse(readFileSync(store, 'utf8')) : {};

if (arg !== 'report') {
  const providers = arg ? [arg] : ['gemini', 'groq'];
  if (providers.some((p) => !MODELS[p])) { console.error('Use: npm run eval  |  npm run eval -- gemini  |  npm run eval -- groq  |  npm run eval -- report'); process.exit(1); }
  for (const p of providers) {
    saved[p] = await runModel(p);
    writeFileSync(store, JSON.stringify(saved, null, 2) + '\n'); // save after each model
  }
}
writeReport(saved);
console.log('\nWrote RESULTS.md' + (arg === 'report' ? '' : ' and eval/results.json'));
