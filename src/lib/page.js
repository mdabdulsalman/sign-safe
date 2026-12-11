// Functions injected into the contract page with chrome.scripting (activeTab only).
// They read text and draw highlights; nothing is sent anywhere.

export function readPage() {
  const sel = String(getSelection?.() || '').trim();
  const main = document.querySelector('article, main, [role="main"]');
  const root = main && main.innerText.length > 1500 ? main : document.body;
  return { title: document.title, url: location.href, selection: sel, text: root ? root.innerText : '' };
}

export function highlight(items) {
  const STYLE_ID = 'sign-safe-style';
  document.querySelectorAll('mark[data-ss]').forEach((m) => m.replaceWith(...m.childNodes));
  document.body.normalize();
  if (!document.getElementById(STYLE_ID)) {
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = `mark[data-ss]{border-radius:3px;padding:1px 0;color:inherit;scroll-margin:120px;transition:outline .2s}
mark[data-ss="high"]{background:rgba(239,68,68,.28);box-shadow:inset 0 -2px 0 rgba(220,38,38,.9)}
mark[data-ss="medium"]{background:rgba(245,158,11,.28);box-shadow:inset 0 -2px 0 rgba(217,119,6,.9)}
mark[data-ss="low"]{background:rgba(59,130,246,.18);box-shadow:inset 0 -2px 0 rgba(37,99,235,.7)}
mark[data-ss].ss-focus{outline:3px solid #111;outline-offset:2px}`;
    document.head.appendChild(st);
  }
  if (!items || !items.length) return 0;
  // Build one normalised string over all visible text nodes, with a map back to nodes.
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement && !/^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA)$/.test(n.parentElement.tagName) && n.nodeValue.trim() ? 1 : 2),
  });
  const nodes = []; let hay = ''; const map = []; let prevSpace = true;
  for (let n; (n = walker.nextNode());) {
    const v = n.nodeValue;
    for (let i = 0; i < v.length; i++) {
      let c = v[i];
      if (/\s/.test(c)) { if (prevSpace) continue; c = ' '; prevSpace = true; } else prevSpace = false;
      if (c === '‘' || c === '’') c = "'";
      if (c === '“' || c === '”') c = '"';
      hay += c.toLowerCase(); map.push([nodes.length, i]);
    }
    nodes.push(n);
    if (!prevSpace) { hay += ' '; map.push([nodes.length - 1, v.length]); prevSpace = true; }
  }
  const norm = (s) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…$/, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const ranges = [];
  for (const it of items) {
    const q = norm(it.quote || '');
    if (q.length < 15) continue;
    let i = hay.indexOf(q), len = q.length;
    if (i < 0) { const head = q.slice(0, 80); i = hay.indexOf(head); len = head.length; }
    if (i < 0) continue;
    ranges.push({ a: i, b: i + len - 1, sev: it.severity, key: it.key });
  }
  // Wrap from the end so earlier offsets stay valid.
  let count = 0;
  const segs = [];
  for (const r of ranges) {
    const [na, oa] = map[r.a], [nb, ob] = map[r.b];
    for (let k = na; k <= nb; k++) {
      const s = k === na ? oa : 0, e = k === nb ? ob + 1 : nodes[k].nodeValue.length;
      if (e > s) segs.push({ k, s, e, sev: r.sev, key: r.key });
    }
    count++;
  }
  segs.sort((x, y) => y.k - x.k || y.s - x.s);
  for (const g of segs) {
    const node = nodes[g.k];
    const range = document.createRange();
    try {
      range.setStart(node, Math.min(g.s, node.nodeValue.length));
      range.setEnd(node, Math.min(g.e, node.nodeValue.length));
      const m = document.createElement('mark');
      m.dataset.ss = g.sev; m.dataset.ssKey = g.key; m.title = 'Sign-Safe: ' + g.sev + ' risk';
      range.surroundContents(m);
    } catch {}
  }
  return count;
}

export function focusHighlight(key) {
  document.querySelectorAll('mark.ss-focus').forEach((m) => m.classList.remove('ss-focus'));
  const marks = document.querySelectorAll(`mark[data-ss-key="${CSS.escape(String(key))}"]`);
  if (!marks.length) return false;
  marks.forEach((m) => m.classList.add('ss-focus'));
  marks[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
  return true;
}

export function clearHighlights() {
  document.querySelectorAll('mark[data-ss]').forEach((m) => m.replaceWith(...m.childNodes));
  document.body.normalize();
}
