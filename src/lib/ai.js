// AI review: on-device Gemini Nano first, bring-your-own-key cloud as opt-in.
// The extension never talks to any server of its own. In BYOK mode text goes
// straight from this browser to the provider the user chose.
import { locateQuote } from './rules.js';

const SYSTEM = `You are a careful contract reviewer protecting a freelancer or small business owner who is about to sign.
Find clauses that are risky or one-sided for the signer. For each, copy the exact clause text as "quote" (verbatim, no paraphrasing),
give a short "title", "severity" (high, medium or low), "why" (one plain-English sentence on the real-world consequence),
and "ask" (replacement wording the signer can propose). Only report real risks that appear in the text. If none, return an empty list.`;

const FINDINGS_SCHEMA = {
  type: 'object',
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          severity: { type: 'string', enum: ['high', 'medium', 'low'] },
          quote: { type: 'string' },
          why: { type: 'string' },
          ask: { type: 'string' },
        },
        required: ['title', 'severity', 'quote', 'why', 'ask'],
      },
    },
  },
  required: ['findings'],
};

const SUMMARY_PROMPT = (text) => `In at most 3 short sentences of plain English, say what this agreement is, what the signer must deliver or pay, and the single biggest risk for the signer.\n\nAGREEMENT:\n${text}`;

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

// Keep only findings whose quote really exists in the contract.
export function verify(text, raw, source) {
  const kept = [];
  let dropped = 0;
  for (const f of raw || []) {
    const loc = locateQuote(text, f.quote);
    if (!loc) { dropped++; continue; }
    kept.push({
      id: 'ai_' + kept.length, title: String(f.title || 'Risky clause').slice(0, 80),
      severity: ['high', 'medium', 'low'].includes(f.severity) ? f.severity : 'medium',
      quote: loc.text.length > 420 ? loc.text.slice(0, 419) + '…' : loc.text, start: loc.start, end: loc.end,
      why: String(f.why || ''), ask: String(f.ask || ''), source,
    });
  }
  return { findings: kept, dropped };
}

export async function analyzeOnDevice(text, { onProgress = () => {}, maxChunks = 10 } = {}) {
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
    return { ...verify(text, raw, 'on-device AI'), summary, model: 'Chrome built-in AI (Gemini Nano), on your device' };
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

export async function analyzeCloud(text, { provider, key, model, onProgress = () => {} }) {
  const body = text.slice(0, 120000);
  onProgress({ stage: 'review', done: 0, total: 1 });
  const userMsg = `Review this agreement. Return JSON: {"findings":[...], "summary":"<=3 plain sentences: what it is, what the signer must do, biggest risk"}.\n\nAGREEMENT:\n${body}`;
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
  const { findings, dropped } = verify(text, json?.findings, PROVIDERS[provider].label);
  return { findings, dropped, summary: String(json?.summary || ''), model: `${PROVIDERS[provider].label} · ${model} (your key)` };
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
