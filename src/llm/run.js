// Runs one Session 2 check: call the model, validate, and retry once with the errors.
import { CALL } from './models.js';
import { buildPrompt } from './prompt.js';
import { validate } from './validate.js';
import { MODELS, PRICES } from '../../config.js';

export async function analyse(provider, docText, { onToken = () => {}, onStatus = () => {}, onReset = () => {}, forceRetry = false } = {}) {
  const t0 = performance.now();
  const tokens = { in: 0, out: 0 };
  let lastErrors = null;
  let hiccups = 0; // temporary provider problems that were repeated

  // A busy server or a cut-off stream is the provider's problem, not a bad reply:
  // repeat that same request once, without using up the validation retry.
  async function call(prompt) {
    try {
      return await CALL[provider](prompt, onToken);
    } catch (e) {
      if (!e.transient) throw e;
      hiccups++;
      console.warn(`[${provider}] ${e.message}. Sending the same request again…`);
      onReset();
      await new Promise((r) => setTimeout(r, 2000));
      return CALL[provider](prompt, onToken);
    }
  }

  for (let attempt = 1; attempt <= 2; attempt++) {
    onStatus(attempt === 1 ? 'Streaming…' : 'Reply failed validation. Retrying once…', attempt);

    let reply;
    try {
      reply = await call(buildPrompt(docText, lastErrors));
    } catch (e) {
      lastErrors = [`Request failed: ${e.message}`];
      console.error(`[${provider}] attempt ${attempt}:`, e.message);
      continue;
    }
    tokens.in += reply.inTok;
    tokens.out += reply.outTok;

    let check = validate(reply.text, docText);
    if (forceRetry && attempt === 1) check = { ok: false, errors: ['(demo) forced failure to show the retry'] };

    if (check.ok) return result(true, check.data, attempt, null);

    lastErrors = check.errors;
    console.warn(`[${provider}] attempt ${attempt} failed validation:`, check.errors);
  }
  return result(false, null, 2, lastErrors);

  function result(ok, data, attempts, errors) {
    const price = PRICES[provider] || { in: 0, out: 0 };
    return {
      ok, data, attempts, errors, tokens, hiccups,
      provider, model: MODELS[provider],
      latencyMs: Math.round(performance.now() - t0),
      costUsd: (tokens.in * price.in + tokens.out * price.out) / 1e6,
    };
  }
}
