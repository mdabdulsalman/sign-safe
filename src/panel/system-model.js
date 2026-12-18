// System Model: checks the page with one of two free cloud models (Google Gemini, or Qwen on Groq),
// streams the reply, validates the JSON and retries once if it fails.
// Separate from Settings and the main "Check this page" button.
import { analyse } from '../llm/run.js';
import { readPage } from '../lib/page.js';

const $ = (id) => document.getElementById(id);
const HOSTS = {
  gemini: 'https://generativelanguage.googleapis.com/*',
  groq: 'https://api.groq.com/*',
};
let running = false;

// "Use the System Model" links: close Settings if open, scroll to the box and highlight it.
document.querySelectorAll('.sm-go').forEach((a) => a.addEventListener('click', (e) => {
  e.preventDefault();
  const dlg = $('settings');
  if (dlg && dlg.open) dlg.close();
  $('sm').scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('sm').classList.add('flash');
  setTimeout(() => $('sm').classList.remove('flash'), 1500);
  $('sm-run').focus({ preventScroll: true });
}));

$('sm-run').onclick = async () => {
  if (running) return;
  const provider = $('sm-model').value;

  // Ask Chrome for access to this one provider. It only asks the first time.
  const granted = await chrome.permissions.request({ origins: [HOSTS[provider]] });
  if (!granted) return setStatus('⚠ Sign-Safe needs your permission to reach this AI provider.');

  running = true;
  $('sm-run').disabled = true;
  clearResult();
  try {
    setStatus('Reading this page…');
    const text = await getPageText();
    if (!text) return;

    $('sm-live').hidden = false;
    const r = await analyse(provider, text, {
      forceRetry: $('sm-force').checked,
      onStatus: (_msg, attempt) => {
        setStatus(attempt === 1 ? 'Reading the contract…' : 'Double-checking the answer…');
        if (attempt === 2) $('sm-live').textContent = ''; // the retry streams fresh
      },
      onReset: () => { $('sm-live').textContent = ''; }, // the provider cut the stream; it is sent again
      onToken: (t) => {
        $('sm-live').textContent += t;
        $('sm-live').scrollTop = $('sm-live').scrollHeight;
      },
    });
    console.log('System Model result', r);
    showResult(r);
  } catch (e) {
    setStatus('⚠ Something went wrong: ' + e.message);
  } finally {
    running = false;
    $('sm-run').disabled = false;
  }
};

// Read the active tab. If more than 200 characters are selected, only the selection is checked.
async function getPageText() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readPage });
    const text = result.selection && result.selection.length > 200 ? result.selection : result.text;
    if (!text || text.trim().length < 200) {
      setStatus('⚠ This page has very little text. Open the contract page, or select its text first.');
      return '';
    }
    return text;
  } catch {
    setStatus('⚠ Click the Sign-Safe icon in the toolbar while on this page, then try again.');
    return '';
  }
}

function showResult(r) {
  $('sm-live').hidden = true;
  const secs = (r.latencyMs / 1000).toFixed(1);

  // Technical details (for the curious, the video and the grader)
  $('sm-details').innerHTML = '';
  const lines = [
    `Model: ${r.model}`,
    `Valid JSON: ${r.ok ? (r.attempts === 1 ? 'yes, first try' : 'yes, after one retry') : 'no, failed twice'}`,
    `Time: ${secs} s`,
    `Tokens: ${r.tokens.in} in / ${r.tokens.out} out`,
    `Cost: $0 on the free tier ($${r.costUsd.toFixed(5)} at paid price)`,
  ];
  if (!r.ok) lines.push(`Errors: ${r.errors.join('; ')}`);
  for (const l of lines) {
    const d = document.createElement('div');
    d.textContent = l;
    $('sm-details').append(d);
  }

  if (!r.ok) {
    const busy = r.errors.some((e) => /429|rate|too large|tokens per minute/i.test(e));
    setStatus(busy
      ? '⚠ The free AI is busy right now. Wait a minute, or switch to the other option.'
      : '⚠ The AI\'s answer didn\'t pass our checks twice, so we\'re not showing it. Try again or switch to the other option.');
    return;
  }

  const n = r.data.clauses.length;
  setStatus(`✅ Checked in ${secs} s · ${n ? `${n} clause${n > 1 ? 's' : ''} to review` : 'nothing risky found'}`);
  $('sm-summary').textContent = r.data.summary;
  $('sm-summary').hidden = false;

  for (const c of r.data.clauses) {
    const li = document.createElement('li');
    li.className = `f ${c.risk}`;

    const h = document.createElement('h3');
    const tag = document.createElement('span');
    tag.className = `tag ${c.risk}`;
    tag.textContent = c.risk;
    h.append(tag);

    const quote = document.createElement('blockquote');
    quote.textContent = `“${c.quote}”`;

    const why = document.createElement('div');
    why.className = 'why';
    why.append(label('What it means: '), c.explanation);

    const ask = document.createElement('div');
    ask.className = 'ask';
    ask.append(label('Ask for: '), c.suggested_rewrite);

    li.append(h, quote, why, ask);
    $('sm-clauses').append(li);
  }
}

function label(text) {
  const b = document.createElement('b');
  b.className = 'label';
  b.textContent = text;
  return b;
}
function setStatus(t) { $('sm-status').textContent = t; }
function clearResult() {
  $('sm-live').textContent = '';
  $('sm-live').hidden = true;
  $('sm-summary').hidden = true;
  $('sm-clauses').innerHTML = '';
  setStatus('');
}
