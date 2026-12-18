// Checks every model reply before Sign-Safe uses it.
// Returns { ok: true, data } or { ok: false, errors: [...] }.
const RISKS = ['low', 'medium', 'high'];
const FIELDS = ['quote', 'explanation', 'suggested_rewrite'];

// Lower-case, straighten curly quotes and collapse spaces, so a real quote still matches.
const norm = (s) => String(s).toLowerCase()
  .replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
  .replace(/\s+/g, ' ').trim();

// Remove Qwen's <think> text and ```json fences around the JSON, if any.
export function cleanReply(text) {
  return String(text || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
}

export function validate(text, docText) {
  // 1. Is it JSON at all?
  let data;
  try { data = JSON.parse(cleanReply(text)); }
  catch (e) { return { ok: false, errors: [`Reply is not valid JSON (${e.message})`] }; }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, errors: ['The reply must be one JSON object'] };
  }

  const errors = [];
  // 2. Required top-level fields
  if (typeof data.summary !== 'string' || !data.summary.trim()) errors.push('"summary" must be a non-empty string');
  if (!Array.isArray(data.clauses)) {
    errors.push('"clauses" must be a list');
  } else {
    const doc = norm(docText);
    data.clauses.forEach((c, i) => {
      const at = `clauses[${i}]`;
      if (!c || typeof c !== 'object') { errors.push(`${at} must be an object`); return; }
      // 3. Required clause fields
      for (const f of FIELDS) {
        if (typeof c[f] !== 'string' || !c[f].trim()) errors.push(`${at}.${f} must be a non-empty string`);
      }
      // 4. Allowed values
      if (!RISKS.includes(c.risk)) errors.push(`${at}.risk must be low, medium or high`);
      // 5. The quote must really be in the document
      if (typeof c.quote === 'string' && c.quote.trim() && !doc.includes(norm(c.quote))) {
        errors.push(`${at}.quote is not copied word for word from the document`);
      }
    });
  }
  return errors.length ? { ok: false, errors } : { ok: true, data };
}
