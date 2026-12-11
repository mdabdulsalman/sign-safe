import { runRules, mergeFindings, score, rulesSummary, negotiationEmail, detectDocType, RISK_CRITERIA } from '../lib/rules.js';
import { nanoStatus, analyzeOnDevice, analyzeCloud, listModels, pickDefaultModel, PROVIDERS } from '../lib/ai.js';
import { readPage, highlight, focusHighlight, clearHighlights } from '../lib/page.js';
import { readFile } from '../lib/files.js';

const $ = (id) => document.getElementById(id);
const state = { docType: 'contract', text: '', title: '', tabId: null, findings: [], summary: '', engine: '', filter: 'all', run: 0, bytesSent: 0, provider: null };
let settings = { mode: 'auto', provider: 'gemini', key: '', model: '', me: '' };

// ---------- settings ----------
// The dialog edits a draft. Only "Save" stores it; Cancel, ✕, Esc or clicking outside discards it.
async function loadSettings() {
  settings = { ...settings, ...(await chrome.storage.local.get(['mode', 'provider', 'key', 'model', 'me'])) };
  fillForm(); updatePrivacyPill();
}
function fillForm() {
  document.querySelector(`input[name=mode][value=${settings.mode}]`).checked = true;
  $('provider').value = settings.provider; $('key').value = settings.key || ''; $('me').value = settings.me || '';
  $('model').innerHTML = settings.model ? `<option>${escapeHtml(settings.model)}</option>` : '<option value="">Load models first</option>';
  syncSettingsUI();
}
function readForm() {
  return {
    mode: document.querySelector('input[name=mode]:checked')?.value || 'auto',
    provider: $('provider').value, key: $('key').value.trim(), model: $('model').value, me: $('me').value.trim(),
  };
}
async function saveSettings(patch) { settings = { ...settings, ...patch }; await chrome.storage.local.set(patch); updatePrivacyPill(); }

function syncSettingsUI() { $('byok').hidden = (document.querySelector('input[name=mode]:checked')?.value) !== 'byok'; }

async function updateNanoLine() {
  const s = await nanoStatus();
  $('nano-status').textContent = {
    available: '✓ Chrome built-in AI is ready on this computer.',
    downloadable: 'Chrome built-in AI can be used. Chrome downloads the model once, on first use.',
    downloading: 'Chrome is downloading its built-in AI model…',
    unavailable: 'Chrome\'s built-in AI is off or not supported here. Turn on "On-device AI" in chrome://settings/ai (needs 16 GB RAM or a GPU). Until then Sign-Safe uses its clause rules.',
    unsupported: 'This Chrome version has no built-in AI. Sign-Safe will use its clause rules. Update Chrome to 138+ for AI.',
  }[s] || '';
  return s;
}

function updatePrivacyPill(sent) {
  const pill = $('privacy'), t = $('privacy-text');
  if (settings.mode === 'byok' && settings.key) {
    pill.classList.add('cloud');
    t.textContent = sent != null
      ? `Sent only to ${PROVIDERS[settings.provider].label} with your key. Sign-Safe never sees your contract.`
      : `Your-key mode: your contract goes only to ${PROVIDERS[settings.provider].label}, never to Sign-Safe.`;
  } else {
    pill.classList.remove('cloud');
    t.textContent = sent != null ? 'Scanned on your device. Your contract never left this computer.' : 'Private by design: your contract stays on your device.';
  }
}

$('btn-settings').onclick = async () => { fillForm(); await updateNanoLine(); $('settings').showModal(); };
const dlg = $('settings');
function cancelSettings() { fillForm(); if (dlg.open) dlg.close(); }
$('btn-cancel').onclick = cancelSettings;
$('btn-close').onclick = cancelSettings;
dlg.addEventListener('cancel', (e) => { e.preventDefault(); cancelSettings(); }); // Esc
dlg.addEventListener('click', (e) => { if (e.target === dlg) cancelSettings(); }); // click outside
$('btn-save').onclick = async (e) => {
  e.preventDefault();
  const f = readForm();
  if (f.mode === 'byok' && !f.key) return toast('Add your API key, or pick another mode');
  await saveSettings(f);
  dlg.close(); toast('Settings saved');
};
document.querySelectorAll('input[name=mode]').forEach((r) => r.onchange = syncSettingsUI);
$('provider').onchange = () => { $('model').innerHTML = '<option value="">Load models first</option>'; };
$('btn-forget').onclick = () => { $('key').value = ''; $('model').innerHTML = '<option value="">Load models first</option>'; toast('Key cleared. Press Save to remove it.'); };
$('btn-models').onclick = async () => {
  const provider = $('provider').value, key = $('key').value.trim();
  if (!key) return toast('Paste your API key first');
  const origin = PROVIDERS[provider].host + '*';
  const granted = await chrome.permissions.request({ origins: [origin] });
  if (!granted) return toast('Permission needed to reach ' + PROVIDERS[provider].label);
  $('btn-models').textContent = 'Connecting…';
  try {
    const ids = await listModels(provider, key);
    const def = pickDefaultModel(provider, ids);
    $('model').innerHTML = ids.sort().map((id) => `<option ${id === def ? 'selected' : ''}>${escapeHtml(id)}</option>`).join('');
    toast(`Connected. Press Save to use ${def}`);
  } catch (e) { toast('Could not connect: ' + e.message); }
  finally { $('btn-models').textContent = 'Connect & load models'; }
};

// ---------- inputs ----------
$('btn-page').onclick = () => checkActiveTab();
$('btn-paste').onclick = () => { $('paste-box').hidden = !$('paste-box').hidden; $('paste').focus(); };
$('btn-paste-go').onclick = () => { const t = $('paste').value.trim(); if (t) analyze(t, 'Pasted text', null); };
$('file').onchange = (e) => e.target.files[0] && openFile(e.target.files[0]);
const drop = $('drop');
['dragenter', 'dragover'].forEach((ev) => document.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach((ev) => document.addEventListener(ev, (e) => { e.preventDefault(); if (ev === 'drop' || e.target === document.documentElement) drop.classList.remove('over'); }));
document.addEventListener('drop', (e) => { const f = e.dataTransfer?.files?.[0]; if (f) openFile(f); });

async function openFile(file) {
  showStatus('Reading ' + file.name + ' on this computer…');
  try { const r = await readFile(file); await analyze(r.text, r.title + (r.pages ? ` · ${r.pages} pages` : ''), null); }
  catch (e) { showError(e.message); }
}

async function activeTab() { const [t] = await chrome.tabs.query({ active: true, currentWindow: true }); return t; }

async function checkActiveTab(selectionText) {
  const tab = await activeTab();
  if (!tab) return;
  if (selectionText) return analyze(selectionText, 'Selected text · ' + (tab.title || ''), tab.id);
  showStatus('Reading this page…');
  try {
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readPage });
    const text = result.selection && result.selection.length > 200 ? result.selection : result.text;
    if (!text || text.trim().length < 200) return showError('This page has very little text. If the contract is a PDF, download it and drop it here. Google Docs: File → Download → PDF.');
    await analyze(text, result.title || tab.url, tab.id);
  } catch (e) {
    showError(/Cannot access|activeTab|permission/i.test(e.message)
      ? 'Sign-Safe can only read a page after you click its toolbar icon on that page (privacy by design). Click the Sign-Safe icon, then try again. For PDFs, drop the file here.'
      : e.message);
  }
}

// ---------- analysis ----------
async function analyze(text, title, tabId, docType) {
  const run = ++state.run;
  docType = docType || detectDocType(text);
  Object.assign(state, { docType, text, title, tabId, filter: 'all', summary: '', aiSummary: false, engine: '', bytesSent: 0 });
  hideError();
  const ruleFindings = runRules(text, { docType });
  state.findings = mergeFindings(ruleFindings);
  state.summary = rulesSummary(state.findings, score(state.findings, docType));
  state.engine = 'Clause rules, on your device';
  render();
  updatePrivacyPill(0);

  let ai = null;
  try {
    if (settings.mode === 'byok' && settings.key && settings.model) {
      showStatus(`Asking ${PROVIDERS[settings.provider].label} (your key)…`);
      ai = await analyzeCloud(text, { provider: settings.provider, key: settings.key, model: settings.model, docType });
      state.bytesSent = new TextEncoder().encode(text.slice(0, 120000)).length;
      updatePrivacyPill(state.bytesSent);
    } else if (settings.mode === 'auto') {
      const s = await nanoStatus();
      if (['available', 'downloadable', 'downloading'].includes(s)) {
        showStatus('On-device AI is reading the contract…');
        ai = await analyzeOnDevice(text, { docType, onProgress: (p) => {
          if (run !== state.run) return;
          if (p.stage === 'download') showStatus(`Downloading Chrome's AI model once: ${p.pct}%`);
          if (p.stage === 'review') showStatus(`On-device AI reviewing part ${p.done + 1} of ${p.total}…`);
          if (p.stage === 'summary') showStatus('On-device AI writing a summary…');
        } });
      }
    }
  } catch (e) {
    console.warn(e);
    if (run === state.run) showError('AI review failed (' + e.message + '). Showing clause-rule results.');
  }
  if (run !== state.run) return;
  hideStatus();
  if (ai) {
    state.findings = mergeFindings(ruleFindings, ai.findings);
    if (ai.summary) { state.summary = ai.summary; state.aiSummary = true; }
    state.engine = `Clause rules + ${ai.model}` + (ai.dropped ? ` · ${ai.dropped} AI claim${ai.dropped > 1 ? 's' : ''} dropped (quote not in the document)` : '')
      + (ai.notRisks ? ` · ${ai.notRisks} definition/boilerplate item${ai.notRisks > 1 ? 's' : ''} ignored` : '');
  }
  render();
  if (tabId) paintPage();
}

async function paintPage() {
  if (!state.tabId) return;
  const items = state.findings.filter((f) => f.quote).map((f, i) => ({ quote: f.quote, severity: f.severity, key: keyOf(f, i) }));
  try { await chrome.scripting.executeScript({ target: { tabId: state.tabId }, func: highlight, args: [items] }); } catch {}
}

const keyOf = (f) => `${f.source}-${f.id}-${f.start}`;

// ---------- render ----------
function render() {
  $('results').hidden = false; $('input').hidden = true; $('btn-reset').hidden = false;
  const sc = score(state.findings, state.docType);
  const tos = state.docType === 'tos';
  $('score').textContent = sc.value;
  document.querySelectorAll('.doctype .seg').forEach((b) => b.classList.toggle('on', b.dataset.t === state.docType));
  $('btn-email').hidden = tos;
  const ring = $('ring'); ring.style.setProperty('--v', sc.value); ring.className = 'ring ' + sc.level;
  $('verdict').textContent = sc.verdict;
  $('doc-title').textContent = state.title; $('doc-title').title = state.title;
  const c = { high: 0, medium: 0, low: 0 }; state.findings.forEach((f) => c[f.severity]++);
  $('counts').innerHTML = ['high', 'medium', 'low'].filter((k) => c[k]).map((k) => `<span class="tag ${k}">${c[k]} ${k}</span>`).join('') || '<span class="tag low">no flags</span>';
  $('summary').textContent = state.summary;
  $('summary-card').hidden = !state.aiSummary;
  $('engine').textContent = 'Reviewed by: ' + state.engine;
  document.querySelectorAll('#filters .chip').forEach((b) => b.classList.toggle('on', b.dataset.f === state.filter));
  const list = state.findings.filter((f) => state.filter === 'all' || f.severity === state.filter);
  $('findings').innerHTML = list.map((f) => `
    <li class="f ${f.severity}" data-key="${escapeHtml(keyOf(f))}">
      <h3><span class="tag ${f.severity}">${f.severity}</span>${escapeHtml(f.title)}
        <span class="tag src">${escapeHtml(f.source === 'rules' ? 'Rule' : f.source)}${f.alsoFlaggedBy ? ' + ' + escapeHtml(f.alsoFlaggedBy === 'rules' ? 'Rule' : f.alsoFlaggedBy) : ''}</span></h3>
      ${f.quote ? `<blockquote title="Show on page">“${escapeHtml(f.quote)}”</blockquote>` : '<blockquote class="missing">Missing from the contract</blockquote>'}
      <div class="why">${tos ? '<b>What it means for you:</b> ' : ''}${escapeHtml(f.why)}</div>
      ${tos ? '' : `<div class="ask"><button class="copy" data-copy="${escapeHtml(f.ask)}">Copy</button><b>Ask for:</b> ${escapeHtml(f.ask)}</div>`}
    </li>`).join('') || '<li class="f low"><h3>No issues in this filter</h3></li>';
}

document.querySelector('.doctype').onclick = (e) => {
  const t = e.target.dataset?.t;
  if (t && t !== state.docType && state.text) analyze(state.text, state.title, state.tabId, t);
};
for (const k of ['high', 'medium', 'low', 'ai']) $('crit-' + k).textContent = RISK_CRITERIA[k];

$('filters').onclick = (e) => { const f = e.target.dataset?.f; if (f) { state.filter = f; render(); } };
$('findings').onclick = async (e) => {
  const copy = e.target.closest('.copy');
  if (copy) { await navigator.clipboard.writeText(copy.dataset.copy); return toast('Copied'); }
  const q = e.target.closest('blockquote:not(.missing)');
  if (q && state.tabId) {
    const key = q.closest('li').dataset.key;
    try {
      const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: state.tabId }, func: focusHighlight, args: [key] });
      if (!result) toast('Could not find this clause on the page');
    } catch { toast('Click the Sign-Safe icon on that page to show highlights'); }
  }
};
$('btn-email').onclick = async () => {
  await navigator.clipboard.writeText(negotiationEmail(state.findings, { me: settings.me }));
  toast('Negotiation email copied. Paste it into your reply.');
};
$('btn-report').onclick = () => {
  const sc = score(state.findings, state.docType);
  const md = [`# Sign-Safe report: ${state.title}`, '', `**Risk score:** ${sc.value}/100 (${sc.verdict})`, '', ...(state.aiSummary ? [`**Summary:** ${state.summary}`, ''] : []), `_Reviewed by: ${state.engine}. ${new Date().toLocaleString()}_`, '',
    ...state.findings.map((f, i) => [`## ${i + 1}. ${f.title} (${f.severity})`, f.quote ? `> ${f.quote}` : '> Missing from the contract', '', f.why, '', ...(state.docType === 'tos' ? [] : [`**Ask for:** ${f.ask}`, '']), ''].join('\n')),
    '---', 'Not legal advice.'].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }));
  a.download = 'sign-safe-report.md'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
$('btn-reset').onclick = async () => {
  if (state.tabId) { try { await chrome.scripting.executeScript({ target: { tabId: state.tabId }, func: clearHighlights }); } catch {} }
  Object.assign(state, { text: '', title: '', findings: [], tabId: null, run: state.run + 1 });
  $('results').hidden = true; $('input').hidden = false; $('btn-reset').hidden = true; hideStatus(); hideError(); updatePrivacyPill();
};

// ---------- ui helpers ----------
function showStatus(t) { $('status').hidden = false; $('status-text').textContent = t; }
function hideStatus() { $('status').hidden = true; }
function showError(t) { hideStatus(); $('error').hidden = false; $('error').textContent = t; }
function hideError() { $('error').hidden = true; }
function toast(t) {
  let el = document.querySelector('.toast');
  if (!el) { el = document.createElement('div'); el.className = 'toast'; document.body.appendChild(el); }
  el.textContent = t; el.classList.add('show'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 2600);
}
function fmtBytes(n) { return n < 1024 ? n + ' B' : (n / 1024).toFixed(1) + ' KB'; }
function escapeHtml(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// ---------- start ----------
async function takePending() {
  const p = await chrome.runtime.sendMessage({ type: 'ss:take-pending' }).catch(() => null);
  if (!p) return;
  if (p.kind === 'selection' && p.text) checkActiveTab(p.text);
  else if (p.kind === 'page') checkActiveTab();
}
chrome.runtime.onMessage.addListener((m) => { if (m?.type === 'ss:pending') takePending(); });
await loadSettings();
takePending();
