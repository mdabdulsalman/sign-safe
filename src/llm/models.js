// Calls the two Session 2 models and streams the reply as it arrives.
// Each call returns { text, inTok, outTok }. Keys and model ids come from config.js (never committed).
import { KEYS, MODELS } from '../../config.js';
import { SCHEMA } from './schema.js';
import { SYSTEM } from './prompt.js';

// Read a streamed (server-sent events) reply and hand back each "data:" line.
async function* sseData(response) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (line.startsWith('data:')) yield line.slice(5).trim();
    }
  }
  const last = buf.trim();
  if (last.startsWith('data:')) yield last.slice(5).trim();
}

// Gemini wants the type names in capitals (OBJECT, STRING, ARRAY).
function geminiSchema(s) {
  if (Array.isArray(s)) return s.map(geminiSchema);
  if (!s || typeof s !== 'object') return s;
  const out = {};
  for (const [k, v] of Object.entries(s)) out[k] = k === 'type' ? String(v).toUpperCase() : geminiSchema(v);
  return out;
}

// A temporary problem on the provider's side (busy server, stream cut off). run.js repeats the request once.
function transient(message) { const e = new Error(message); e.transient = true; return e; }
const isServerError = (status) => status >= 500;

async function errorText(r) {
  try { const j = await r.json(); return `${r.status}: ${j.error?.message || JSON.stringify(j)}`; }
  catch { return `${r.status} ${r.statusText}`; }
}

// Model 1: Gemini. The schema is enforced by the API.
async function gemini(prompt, onToken = () => {}) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODELS.gemini)}:streamGenerateContent?alt=sse`;
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': KEYS.gemini },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: geminiSchema(SCHEMA) },
    }),
  });
  if (!r.ok) {
    const msg = 'Gemini ' + await errorText(r);
    throw isServerError(r.status) ? transient(msg) : new Error(msg);
  }

  let text = '', inTok = 0, outTok = 0, finish = '';
  for await (const data of sseData(r)) {
    const j = JSON.parse(data);
    const t = (j.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
    if (t) { text += t; onToken(t); }
    const u = j.usageMetadata;
    if (u) { inTok = u.promptTokenCount || 0; outTok = (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0); }
    if (j.candidates?.[0]?.finishReason) finish = j.candidates[0].finishReason;
  }
  // Under heavy load Google sometimes closes the stream mid-reply without a finish reason.
  if (!finish) throw transient('Gemini stream ended before the reply was complete');
  return { text, inTok, outTok };
}

// Model 2: Qwen on Groq. The schema is given in the prompt.
async function groq(prompt, onToken = () => {}) {
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + KEYS.groq },
    body: JSON.stringify({
      model: MODELS.groq,
      stream: true,
      temperature: 0,
      max_completion_tokens: 1000, // Groq's free tier allows about 1,000 output tokens per minute for this model
      reasoning_format: 'hidden', // keep Qwen's <think> text out of the reply
      messages: [
        { role: 'system', content: `${SYSTEM}\nReturn ONLY one JSON object matching this JSON Schema, with no other text:\n${JSON.stringify(SCHEMA)}` },
        { role: 'user', content: prompt },
      ],
    }),
  });
  if (!r.ok) {
    const msg = 'Groq ' + await errorText(r);
    throw isServerError(r.status) ? transient(msg) : new Error(msg);
  }

  let text = '', inTok = 0, outTok = 0, finish = '';
  for await (const data of sseData(r)) {
    if (data === '[DONE]') break;
    const j = JSON.parse(data);
    const t = j.choices?.[0]?.delta?.content || '';
    if (t) { text += t; onToken(t); }
    const u = j.usage || j.x_groq?.usage;
    if (u) { inTok = u.prompt_tokens || 0; outTok = u.completion_tokens || 0; }
    if (j.choices?.[0]?.finish_reason) finish = j.choices[0].finish_reason;
  }
  if (!finish) throw transient('Groq stream ended before the reply was complete');
  return { text, inTok, outTok };
}

export const CALL = { gemini, groq };
