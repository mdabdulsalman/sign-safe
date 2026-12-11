// AI review: on-device Gemini Nano first, bring-your-own-key cloud as opt-in.
// The extension never talks to any server of its own. In BYOK mode text goes
// straight from this browser to the provider the user chose.
import { locateQuote, RULES, AI_CATEGORIES, AI_KINDS, classifyAIFinding } from './rules.js';

const CATEGORY_GUIDE = RULES.map((r) => `- ${r.id}: ${r.title}`).join('\n') + '\n- other: a real risk that fits none of the above';

const SYSTEM = `You are a careful reviewer protecting a person or small business who is about to agree to a contract or terms of service.
Find clauses that are risky or one-sided for them. For each, copy the exact clause text as "quote" (verbatim, no paraphrasing),
give a short "title", a "category" from the list below, a "kind", "why" (one plain-English sentence on the real-world consequence),
and "ask" (replacement wording they could propose).
"kind" must be one of: risk (creates an obligation, cost or loss of rights for them), definition (explains what a word means),
protective (protects them, e.g. "your content remains yours"), boilerplate (standard legal housekeeping such as severability or no-waiver),
explanation (describes how the service works). Only "risk" items matter; do not pad the list.
Categories:
${CATEGORY_GUIDE}
If there are no real risks, return an empty list.`;

const FINDINGS_SCHEMA = {
  type: 'object',
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          category: { type: 'string', enum: AI_CATEGORIES },
          kind: { type: 'string', enum: AI_KINDS },
          severity: { type: 'string', enum: ['high', 'medium', 'low'] },
          quote: { type: 'string' },
          why: { type: 'string' },
          ask: { type: 'string' },
        },
        required: ['title', 'category', 'kind', 'severity', 'quote', 'why', 'ask'],
      },
    },
  },
  required: ['findings'],
};

const SUMMARY_PROMPT = (text) => `In at most 3 short sentences of plain English, say what this document is, what the person agreeing must do or pay, and the single biggest risk for them.\n\nAGREEMENT:\n${text}`;

const LM_OPTS = { expectedInputs: [{ type: 'text', languages: ['en'] }], expectedOutputs: [{ type: 'text', languages: ['en'] }] };

export async function nanoStatus() {
  try {
    if (typeof LanguageModel === 'undefined') return 'unsupported';
    return await LanguageModel.availability(LM_OPTS); // 'available' | 'downloadable' | 'downloading' | 'unavailable'
  } catch { return 'unsupported'; }
}

export function chunk(text, size = 3500) {
  const paras = text.split(/\n{1,}/);
  const out = []; let cur = '';
  for (const p of paras) {
    if ((cur + '\n' + p).length > size && cur) { out.push(cur); cur = ''; }
    if (p.length > size) { for (let i = 0; i < p.length; i += size) out.push(p.slice(i, i + size)); continue; }
    cur = cur ? cur + '\n' + p : p;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

// Keep only findings whose quote really exists in the document, then let fixed criteria
// (not the model) decide severity, and drop definitions, protective clauses and boilerplate.
export function verify(text, raw, source, docType = 'contract') {
  const kept = [];
  let dropped = 0, notRisks = 0;
  for (const f of raw || []) {
    const loc = locateQuote(text, f.quote);
    if (!loc) { dropped++; continue; }
    const c = classifyAIFinding({ ...f, quote: loc.text }, docType);
    if (!c) { notRisks++; continue; }
    kept.push({
      id: 'ai_' + kept.length, title: String(c.title || 'Risky clause').slice(0, 80), category: c.category,
      severity: c.severity,
      quote: loc.text.length > 420 ? loc.text.slice(0, 419) + '…' : loc.text, start: loc.start, end: loc.end,
      why: String(c.why || ''), ask: String(c.ask || ''), source,
    });
  }
  return { findings: kept, dropped, notRisks };
}

export async function analyzeOnDevice(text, { onProgress = () => {}, maxChunks = 10, docType = 'contract' } = {}) {
  const session = await LanguageModel.create({
    ...LM_OPTS,
    initialPrompts: [{ role: 'system', content: SYSTEM }],
    monitor(m) { m.addEventListener('downloadprogress', (e) => onProgress({ stage: 'download', pct: Math.round(e.loaded * 100) })); },
  });
  try {
    const parts = chunk(text).slice(0, maxChunks);
    const raw = [];
    for (let i = 0; i < parts.length; i++) {
      onProgress({ stage: 'review', done: i, total: parts.length });
      const s = await session.clone();
      try {
        const out = await s.prompt(`Review this part of the agreement:\n\n${parts[i]}`, { responseConstraint: FINDINGS_SCHEMA });
        raw.push(...(safeJSON(out)?.findings || []));
      } catch (e) { console.warn('Sign-Safe: chunk failed', e); }
      finally { s.destroy(); }
    }
    onProgress({ stage: 'summary' });
    let summary = '';
    try {
      const s = await LanguageModel.create({ ...LM_OPTS });
      summary = (await s.prompt(SUMMARY_PROMPT(text.slice(0, 6000)))).trim();
      s.destroy();
    } catch {}
    return { ...verify(text, raw, 'on-device AI', docType), summary, model: 'Chrome built-in AI (Gemini Nano), on your device' };
  } finally { session.destroy(); }
}

// ---------- Bring your own key ----------
export const PROVIDERS = {
  gemini: { label: 'Google Gemini', host: 'https://generativelanguage.googleapis.com/' },
  openai: { label: 'OpenAI', host: 'https://api.openai.com/' },
  anthropic: { label: 'Anthropic Claude', host: 'https://api.anthropic.com/' },
};

// Pick the newest fast, cheap model the key can use, so we don't hard-code ids that go stale.
export async function listModels(provider, key) {
  if (provider === 'gemini') {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key } });
    if (!r.ok) throw new Error(await errText(r));
    const j = await r.json();
    return (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => m.name.replace(/^models\//, ''));
  }
  if (provider === 'openai') {
    const r = await fetch('https://api.openai.com/v1/models', { headers: { Authorization: 'Bearer ' + key } });
    if (!r.ok) throw new Error(await errText(r));
    return ((await r.json()).data || []).map((m) => m.id).filter((id) => /^(gpt|o\d)/.test(id));
  }
  if (provider === 'anthropic') {
    const r = await fetch('https://api.anthropic.com/v1/models?limit=100', { headers: anthropicHeaders(key) });
    if (!r.ok) throw new Error(await errText(r));
    return ((await r.json()).data || []).map((m) => m.id);
  }
  return [];
}

export function pickDefaultModel(provider, ids) {
  const prefs = {
    gemini: [/flash(?!.*(image|tts|audio|live|thinking|exp))/i, /flash/i, /pro/i],
    openai: [/mini|luna|nano/i, /^gpt/i],
    anthropic: [/haiku/i, /sonnet/i],
  }[provider] || [];
  const sorted = [...ids].sort(versionDesc);
  for (const p of prefs) { const hit = sorted.find((id) => p.test(id) && !/preview|exp|latest-.*audio/i.test(id)); if (hit) return hit; }
  return sorted[0] || '';
}

function versionDesc(a, b) {
  const v = (s) => (s.match(/\d+(\.\d+)?/g) || ['0']).map(Number);
  const A = v(a), B = v(b);
  for (let i = 0; i < Math.max(A.length, B.length); i++) { const d = (B[i] || 0) - (A[i] || 0); if (d) return d; }
  return a.localeCompare(b);
}

export async function analyzeCloud(text, { provider, key, model, onProgress = () => {}, docType = 'contract' }) {
  const body = text.slice(0, 120000);
  onProgress({ stage: 'review', done: 0, total: 1 });
  const userMsg = `Review this document. Return JSON: {"findings":[{title, category, kind, severity, quote, why, ask}], "summary":"<=3 plain sentences: what it is, what the person must do, biggest risk"}.\n\nAGREEMENT:\n${body}`;
  let json;
  if (provider === 'gemini') {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: 'user', parts: [{ text: userMsg }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
      }),
    });
    if (!r.ok) throw new Error(await errText(r));
    const j = await r.json();
    json = safeJSON(j.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '');
  } else if (provider === 'openai') {
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({ model, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: userMsg }] }),
    });
    if (!r.ok) throw new Error(await errText(r));
    json = safeJSON((await r.json()).choices?.[0]?.message?.content || '');
  } else if (provider === 'anthropic') {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: { ...anthropicHeaders(key), 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: 4096, system: SYSTEM + '\nRespond with a single JSON object only, no prose.', messages: [{ role: 'user', content: userMsg }] }),
    });
    if (!r.ok) throw new Error(await errText(r));
    json = safeJSON(((await r.json()).content || []).map((c) => c.text || '').join(''));
  } else throw new Error('Unknown provider');
  const { findings, dropped, notRisks } = verify(text, json?.findings, PROVIDERS[provider].label, docType);
  return { findings, dropped, notRisks, summary: String(json?.summary || ''), model: `${PROVIDERS[provider].label} · ${model} (your key)` };
}

function anthropicHeaders(key) {
  return { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' };
}

async function errText(r) {
  let msg = `${r.status} ${r.statusText}`;
  try { const j = await r.json(); msg = j.error?.message || j.message || msg; } catch {}
  return msg;
}

export function safeJSON(s) {
  if (!s) return null;
  try { return JSON.parse(s); } catch {}
  const m = String(s).match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch {} }
  return null;
}
