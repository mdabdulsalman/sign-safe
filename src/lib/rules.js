// Sign-Safe rule engine. Pure functions, no browser APIs, runs fully offline.
// Each rule finds a risky clause type and says why it matters and what to ask for instead.

export const SEVERITY_WEIGHT = { high: 25, medium: 12, low: 5 };

const WORD_NUMBERS = {
  thirty: 30, forty: 40, 'forty-five': 45, fortyfive: 45, sixty: 60, seventy: 70,
  'seventy-five': 75, eighty: 80, ninety: 90, 'one hundred twenty': 120, 'one hundred eighty': 180,
};

export const RULES = [
  {
    id: 'auto_renewal', title: 'Automatic renewal', severity: 'medium',
    patterns: [/\b(automatic(ally)?\s+renew|renews?\s+automatically|auto-?renew|successive\s+(renewal\s+)?(terms?|periods?))/i],
    why: 'The contract keeps running (and billing) unless you remember to cancel inside a narrow window.',
    ask: 'This Agreement will not renew automatically. Any renewal requires the written agreement of both parties.',
  },
  {
    id: 'long_notice', scope: 'contract', title: 'Long notice period to exit', severity: 'medium',
    patterns: [/\b(\d{2,3}|thirty|forty(-| )?five|sixty|seventy(-| )?five|ninety|one hundred (twenty|eighty))\s*(\(\d+\)\s*)?(calendar\s+|business\s+)?days['’]?\s+(prior\s+)?(written\s+)?notice/i],
    check: (m) => toDays(m[1]) >= 60,
    why: 'You are locked in for months after you decide to leave, and may owe fees for that whole period.',
    ask: 'Either party may terminate this Agreement for any reason with fourteen (14) days\' written notice.',
  },
  {
    id: 'one_sided_termination', tosSeverity: 'medium', title: 'Only the other side can walk away', severity: 'high',
    patterns: [/\b(client|company|customer|licensor|employer|landlord)\s+may\s+terminate\b[^.;]{0,120}\b(at\s+any\s+time|for\s+any\s+reason|for\s+convenience|without\s+cause|with\s+or\s+without\s+cause|immediately)/i],
    why: 'They can end the deal at any moment, but you are bound. You can lose work mid-project without pay.',
    ask: 'Either party may terminate for convenience on fourteen (14) days\' written notice. Contractor will be paid for all work performed and expenses incurred up to the termination date.',
  },
  {
    id: 'unlimited_liability', title: 'Unlimited liability', severity: 'high',
    patterns: [
      /\bunlimited\s+liabilit/i,
      /\bliab(le|ility)\b[^.;]{0,80}\b(shall\s+not\s+be\s+limited|without\s+(any\s+)?limit)/i,
      /\b(contractor|consultant|vendor|service\s+provider|you)\s+(shall|will)\s+be\s+(fully\s+)?liable\s+for\s+(any\s+and\s+all|all)\b/i,
    ],
    why: 'One mistake could cost you more than the entire contract is worth, with no ceiling.',
    ask: 'Each party\'s total liability under this Agreement is limited to the fees paid or payable in the twelve (12) months before the claim.',
  },
  {
    id: 'broad_indemnity', tosSeverity: 'medium', tosWhy: 'If your use of the service gets them sued, you agree to cover their legal costs.', title: 'Broad one-way indemnity', severity: 'high',
    patterns: [/\b(indemnify|hold\s+harmless)\b[^.]{0,250}\b(any\s+and\s+all|all\s+claims|regardless\s+of|whether\s+or\s+not|arising\s+out\s+of\s+or\s+(in\s+any\s+way\s+)?(related|relating))/i],
    why: 'You agree to pay their legal costs and damages, even for problems you did not cause.',
    ask: 'Each party will indemnify the other only for third-party claims caused by its own gross negligence, wilful misconduct or breach of this Agreement.',
  },
  {
    id: 'ip_grab', tosSeverity: 'medium', title: 'Takes your pre-existing work or all your IP', severity: 'high',
    patterns: [
      /\b(assigns?|transfers?|conveys?)\b[^.]{0,120}\b(all|any)\s+(of\s+)?(its\s+|their\s+|contractor['’]s\s+|your\s+)?(right,?\s+title,?\s+and\s+interest|intellectual\s+property)[^.]{0,250}\b(pre-?existing|prior|whether\s+or\s+not|during\s+the\s+term|any\s+time|before\s+or\s+after)/i,
      /\bincluding\s+(any\s+)?(pre-?existing|background|prior)\s+(materials|intellectual\s+property|ip|tools|code)\b/i,
    ],
    why: 'You could lose rights to your own templates, code or tools that you built before this client and reuse for others.',
    ask: 'Client owns the final deliverables once paid in full. Contractor keeps all pre-existing materials and grants Client a non-exclusive licence to use them within the deliverables.',
  },
  {
    id: 'ip_before_payment', scope: 'contract', title: 'IP transfers before you are paid', severity: 'medium',
    patterns: [/\bwork(s)?\s+(made\s+)?for\s+hire\b/i, /\b(upon|on)\s+creation\b[^.]{0,80}\b(property|owned|vest)/i],
    why: 'They own the work from day one, so if they never pay you have no leverage to get paid.',
    ask: 'Ownership of the deliverables transfers to Client only upon receipt of full payment.',
  },
  {
    id: 'non_compete', scope: 'contract', title: 'Non-compete', severity: 'high',
    patterns: [
      /\bnon-?compet(e|ition)\b/i,
      /\bshall\s+not\b[^.]{0,80}\b(provide\s+(similar\s+)?services|perform\s+(similar\s+)?services|engage|work)\b[^.]{0,120}\b(competitor|competing|compete|any\s+other\s+(client|company|business)|same\s+industry)/i,
    ],
    why: 'It can stop you working for other clients in your own field, which is your income.',
    ask: 'Delete the non-compete. Contractor is free to provide services to other clients, provided Client\'s confidential information is protected.',
  },
  {
    id: 'non_solicit', scope: 'contract', title: 'Non-solicitation', severity: 'low',
    patterns: [/\b(not|never)\s+(directly\s+or\s+indirectly\s+)?(solicit|hire|engage|employ)\b[^.]{0,120}\b(employees|clients|customers|personnel)/i],
    why: 'Limits who you can work with or hire after the contract ends. Usually acceptable if short (6–12 months).',
    ask: 'Limit non-solicitation to twelve (12) months and only to people Contractor worked with directly under this Agreement.',
  },
  {
    id: 'exclusivity', scope: 'contract', title: 'Exclusivity', severity: 'medium',
    patterns: [/\b(exclusive(ly)?\s+(basis|provider|services|relationship)|on\s+an\s+exclusive|exclusivity)\b/i],
    why: 'You may be barred from taking similar work elsewhere while the contract runs.',
    ask: 'This is a non-exclusive engagement.',
  },
  {
    id: 'slow_payment', scope: 'contract', title: 'Slow payment terms', severity: 'medium',
    patterns: [
      /\bnet\s*-?\s*(60|75|90|120)\b/i,
      /\bwithin\s+(\d{2,3}|sixty|seventy(-| )?five|ninety|one hundred twenty)\s*(\(\d+\)\s*)?days\s+(of|after|from|following)\s+(receipt|the\s+(date\s+of\s+)?invoice|invoice|acceptance|approval)/i,
    ],
    check: (m) => { const n = m[1] && /^net/i.test(m[0]) ? Number(m[1]) : toDays(m[1]); return n >= 60; },
    why: 'You fund their cash flow for two to four months. Freelancers commonly get Net 15 or Net 30.',
    ask: 'Invoices are payable within fifteen (15) days of receipt. Late payments accrue interest at 1.5% per month.',
  },
  {
    id: 'sole_discretion', scope: 'contract', title: '"Sole discretion" approval', severity: 'medium',
    patterns: [/\b(sole|absolute|unfettered)\s+(and\s+absolute\s+)?discretion\b/i, /\bto\s+(the\s+)?(client|company|customer)['’]?s?\s+(complete\s+)?satisfaction\b/i],
    why: 'They decide alone whether your work is acceptable, which can be used to delay or refuse payment.',
    ask: 'Deliverables are accepted unless Client gives written notice of a material non-conformity with the agreed specification within five (5) business days.',
  },
  {
    id: 'withhold_payment', scope: 'contract', title: 'Right to withhold or set off payment', severity: 'medium',
    patterns: [/\b(withhold|suspend|delay)\s+(any\s+)?(payment|fees|amounts)/i, /\bset-?\s?off\b/i],
    why: 'They can hold back money you have earned based on their own claim of a problem.',
    ask: 'Client may withhold only the disputed portion of an invoice, must notify Contractor in writing within ten (10) days, and pays the undisputed amount on time.',
  },
  {
    id: 'unilateral_changes', tosSeverity: 'medium', tosWhy: 'They can rewrite the rules later. Your only real choice then is to accept or stop using the service.', title: 'They can change the terms anytime', severity: 'high',
    patterns: [/\bmay\s+(modify|amend|change|update|revise)\b[^.]{0,60}\b(this\s+agreement|these\s+terms|the\s+terms|the\s+agreement|pricing|fees)\b[^.]{0,120}\b(at\s+any\s+time|without\s+(prior\s+)?notice|sole\s+discretion|from\s+time\s+to\s+time)/i],
    why: 'What you sign today is not what binds you tomorrow.',
    ask: 'This Agreement may be amended only in a written document signed by both parties.',
  },
  {
    id: 'unlimited_revisions', scope: 'contract', title: 'Unlimited revisions or scope creep', severity: 'medium',
    patterns: [/\bunlimited\s+(revisions|changes|rounds|edits|support)\b/i, /\b(any|all)\s+(additional\s+)?(services|tasks|work)\s+(reasonably\s+)?requested\s+by\s+(the\s+)?(client|company)/i],
    why: 'The fixed price stays the same while the work keeps growing.',
    ask: 'The fee includes two (2) rounds of revisions. Additional changes are billed at the hourly rate in Schedule A.',
  },
  {
    id: 'arbitration', title: 'Forced arbitration / class-action waiver', severity: 'medium',
    patterns: [/\bbinding\s+arbitration\b/i, /\bclass[-\s]action\b[^.]{0,60}\bwaive|waive\b[^.]{0,60}\bclass[-\s]action/i],
    why: 'You give up going to court. Arbitration can be costly and is usually held where they choose.',
    ask: 'Disputes may be brought in small-claims court or the courts of Contractor\'s home state. Arbitration, if any, is optional and costs are borne by Client.',
  },
  {
    id: 'jury_waiver', title: 'Jury trial waiver', severity: 'low',
    patterns: [/\bwaive[sd]?\b[^.]{0,60}\b(right\s+to\s+(a\s+)?)?(trial\s+by\s+jury|jury\s+trial)/i],
    why: 'Removes a protection you would otherwise have in a dispute.',
    ask: 'Delete the jury-trial waiver.',
  },
  {
    id: 'far_venue', title: 'Disputes only in their home courts', severity: 'low',
    patterns: [/\bexclusive\s+(jurisdiction|venue)\b/i],
    why: 'You may have to travel (and hire a local lawyer) to enforce your rights.',
    ask: 'Disputes may be brought in the courts where the defendant is located.',
  },
  {
    id: 'penalties', scope: 'contract', title: 'Penalties or liquidated damages', severity: 'medium',
    patterns: [/\bliquidated\s+damages\b/i, /\b(early\s+termination|cancellation)\s+fee\b/i, /\bpenalt(y|ies)\s+of\b/i],
    why: 'A fixed amount you owe if something slips, often out of proportion to any real loss.',
    ask: 'Delete the penalty clause. Each party remains liable only for actual, proven damages, subject to the liability cap.',
  },
  {
    id: 'personal_guarantee', scope: 'contract', title: 'Personal guarantee', severity: 'high',
    patterns: [/\bpersonal(ly)?\s+guarant/i, /\bpersonally\s+liable\b/i],
    why: 'Your personal savings and home are on the line, not just your business.',
    ask: 'Delete the personal guarantee. Obligations are those of the contracting entity only.',
  },
  {
    id: 'perpetual_confidentiality', title: 'Confidentiality that never ends', severity: 'low',
    patterns: [/\bconfidential[^.]{0,200}\b(in\s+perpetuity|perpetual(ly)?|indefinitely|survive\s+(the\s+)?termination\s+(of\s+this\s+agreement\s+)?indefinitely)/i],
    why: 'A duty with no end date. Two to five years is normal except for true trade secrets.',
    ask: 'Confidentiality obligations last three (3) years after termination, except for trade secrets, which are protected for as long as they remain trade secrets.',
  },
];

// Clauses typical of consumer terms of service.
RULES.push(
  {
    id: 'account_termination', title: 'They can suspend or close your account', severity: 'medium', scope: 'tos',
    patterns: [/\b(may|can|reserve\s+the\s+right\s+to)\s+(suspend|terminate|disable|close|delete)\b[^.]{0,60}\b(your\s+)?(access|account)/i],
    why: 'You could lose access to the account and anything stored in it. Keep your own backups of important data.',
    ask: 'Ask for advance notice, a reason, and a chance to export your data before an account is closed.',
  },
  {
    id: 'content_license', title: 'Broad licence to your content', severity: 'medium', scope: 'tos',
    patterns: [/\blicen[cs]e\b[^.]{0,300}\b(host|reproduce|distribute|publicly\s+(perform|display)|create\s+derivative\s+works|sublicense)/i, /\b(host|reproduce|distribute)\b[^.]{0,80}\byour\s+content\b/i],
    why: 'You keep ownership, but they may copy, adapt, display and share what you upload, often worldwide and for free.',
    ask: 'Limit the licence to operating the service, ending when you delete your content.',
  },
);

// Clauses whose *absence* is a risk (contracts only).
export const MISSING_RULES = [
  {
    id: 'no_liability_cap', title: 'No cap on liability', severity: 'medium',
    present: /\b(limitation\s+of\s+liability|liability[^.]{0,80}\b(shall\s+not\s+exceed|will\s+not\s+exceed|limited\s+to|capped|aggregate\s+liability))/i,
    applies: /\b(liab(le|ility)|damages)\b/i,
    why: 'Nothing limits how much you could owe if something goes wrong.',
    ask: 'Add: Each party\'s total liability is limited to the fees paid or payable in the twelve (12) months before the claim.',
  },
  {
    id: 'no_late_fee', title: 'No late-payment protection', severity: 'low',
    present: /\b(late\s+(payment|fee|charge)|interest\s+(at|of)\s+[\d.]+\s*%|overdue)\b/i,
    applies: /\b(invoice|payment|fees?)\b/i,
    why: 'If they pay late, nothing happens to them.',
    ask: 'Add: Late payments accrue interest at 1.5% per month, and Contractor may pause work while any invoice is more than fifteen (15) days overdue.',
  },
];

function toDays(word) {
  if (!word) return 0;
  const w = String(word).toLowerCase().replace(/\s+/g, ' ').trim();
  if (/^\d+$/.test(w)) return Number(w);
  return WORD_NUMBERS[w] ?? WORD_NUMBERS[w.replace(/[- ]/g, '')] ?? 0;
}

// Split text into sentence-like clauses with offsets, so each finding quotes one clause.
export function segment(text) {
  const out = [];
  const re = /[^.;!?\n]+(?:[.;!?]+|\n|$)/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const raw = m[0];
    const lead = raw.length - raw.trimStart().length;
    const s = raw.trim();
    if (s.length >= 8) out.push({ text: s, start: m.index + lead, end: m.index + lead + s.length });
    if (m[0].length === 0) re.lastIndex++;
  }
  return out;
}

function clip(quote, max = 420) {
  return quote.length <= max ? quote : quote.slice(0, max - 1).trimEnd() + '…';
}

export function rulesFor(docType) {
  return RULES.filter((r) => !r.scope || r.scope === (docType === 'tos' ? 'tos' : 'contract'));
}

// Severity and explanation depend on whether you can negotiate (contract) or only accept (terms of service).
export function severityFor(rule, docType) { return (docType === 'tos' && rule.tosSeverity) || rule.severity; }

export function runRules(text, { docType = 'contract' } = {}) {
  const findings = [];
  const seen = new Set();
  for (const rule of rulesFor(docType)) {
    for (const pattern of rule.patterns) {
      const g = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : pattern.flags + 'g');
      let m;
      while ((m = g.exec(text)) !== null) {
        if (rule.check && !rule.check(m)) continue;
        const endAt = m.index + m[0].length;
        const sent = sentenceAround(text, Math.max(m.index, endAt - 1), endAt);
        if (sent.text.split(/\s+/).length < 6) continue; // headings like "Non-Competition"
        const key = rule.id + ':' + sent.start;
        if (seen.has(key) || seen.has(rule.id + ':any:' + sent.start)) continue;
        seen.add(key);
        const base = {
          id: rule.id, title: rule.title, severity: severityFor(rule, docType),
          quote: clip(sent.text), start: sent.start, end: sent.end,
          why: (docType === 'tos' && rule.tosWhy) || rule.why, ask: rule.ask, source: 'rules',
        };
        // A clause ending in ":" introduces a list; read the list too.
        const ctx = /:\s*$/.test(sent.text) ? sent.text + ' ' + text.slice(sent.end, sent.end + 500) : sent.text;
        const refined = refineFinding(rule.id, ctx, docType, base);
        if (refined) findings.push(refined);
      }
    }
  }
  const found = new Set(findings.map((f) => f.id));
  for (const rule of docType === 'tos' ? [] : MISSING_RULES) {
    if (rule.id === 'no_liability_cap' && found.has('unlimited_liability')) continue;
    if (rule.applies.test(text) && !rule.present.test(text)) {
      findings.push({ id: rule.id, title: rule.title, severity: rule.severity, quote: null, start: -1, end: -1, why: rule.why, ask: rule.ask, source: 'rules', missing: true });
    }
  }
  return findings;
}

// Expand a match to its surrounding clause, keeping long lists intact.
function sentenceAround(text, s, e) {
  let a = s;
  while (a > 0 && !/[.;!?\n]/.test(text[a - 1])) a--;
  let b = e;
  while (b < text.length && !/[.;!?\n]/.test(text[b])) b++;
  if (b < text.length) b++;
  const raw = text.slice(a, b);
  const lead = raw.length - raw.trimStart().length;
  const t = raw.trim();
  return { text: t, start: a + lead, end: a + lead + t.length };
}

export const VERDICTS = {
  contract: ['Looks standard', 'A few points to review', 'Please review these before signing'],
  tos: ['Standard terms', 'Worth knowing before you agree', 'Please review these before agreeing'],
};

export function score(findings, docType = 'contract') {
  const total = findings.reduce((sum, f) => sum + (SEVERITY_WEIGHT[f.severity] || 0), 0);
  const value = Math.min(100, total);
  const v = VERDICTS[docType] || VERDICTS.contract;
  const verdict = value >= 50 ? v[2] : value >= 20 ? v[1] : v[0];
  const level = value >= 50 ? 'high' : value >= 20 ? 'medium' : 'low';
  return { value, verdict, level };
}

const ORDER = { high: 0, medium: 1, low: 2 };

// Merge rule and AI findings; prefer the rule version when both flag the same clause.
export function mergeFindings(...lists) {
  const out = [];
  for (const f of lists.flat()) {
    const dup = out.find((g) =>
      (g.id === f.id && g.start === f.start) ||
      (f.start >= 0 && g.start >= 0 && overlap(g, f) > 0.6 && sameTopic(g, f)));
    if (dup) {
      // The fixed rule wins over the AI's opinion; the AI only confirms it.
      if (f.source !== dup.source) dup.alsoFlaggedBy = f.source;
      if (dup.source !== 'rules' && f.source === 'rules') Object.assign(dup, { ...f, alsoFlaggedBy: dup.source });
      continue;
    }
    out.push({ ...f });
  }
  return out.sort((a, b) => ORDER[a.severity] - ORDER[b.severity] || (a.start < 0) - (b.start < 0) || a.start - b.start);
}

function overlap(a, b) {
  const s = Math.max(a.start, b.start), e = Math.min(a.end, b.end);
  if (e <= s) return 0;
  return (e - s) / Math.min(a.end - a.start, b.end - b.start);
}
function sameTopic(a, b) {
  const words = (x) => new Set(x.title.toLowerCase().match(/[a-z]{4,}/g) || []);
  const A = words(a), B = words(b);
  for (const w of A) if (B.has(w)) return true;
  return a.source !== b.source; // AI vs rule on the same clause: treat as the same issue
}

export function rulesSummary(findings, sc) { // kept for reports
  if (!findings.length) return 'No common red flags found. It is still worth reading the payment, scope and termination sections.';
  const high = findings.filter((f) => f.severity === 'high').map((f) => f.title);
  const n = findings.length;
  return `${sc.verdict}. Found ${n} issue${n === 1 ? '' : 's'}` + (high.length ? `, the most serious: ${[...new Set(high)].slice(0, 3).join('; ')}.` : '.');
}

export function negotiationEmail(findings, { counterparty = 'there', me = '' } = {}) {
  const asks = findings.filter((f) => f.severity !== 'low' || findings.length <= 6);
  const lines = asks.map((f, i) => `${i + 1}. ${f.title}: ${f.ask}`);
  return [
    `Hi ${counterparty},`,
    '',
    'Thanks for sending the agreement. I\'m keen to get started. Before I sign, I\'d like to propose a few changes so the terms work fairly for both of us:',
    '',
    ...lines,
    '',
    'Happy to jump on a quick call if it\'s easier to talk these through.',
    '',
    'Best,',
    me || '[Your name]',
  ].join('\n');
}

// Verify an AI-claimed quote exists verbatim (ignoring whitespace/quote-style differences).
export function locateQuote(text, quote) {
  if (!quote) return null;
  const norm = (s) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();
  const { s: hay, map } = normWithMap(text);
  const q = norm(quote).replace(/…$/, '');
  if (q.length < 15) return null;
  let i = hay.indexOf(q);
  let len = q.length;
  if (i < 0) { const head = q.slice(0, 80); i = hay.indexOf(head); len = head.length; }
  if (i < 0) return null;
  const start = map[i], end = map[Math.min(i + len, map.length - 1)];
  return sentenceAround(text, start, end);
}

function normWithMap(text) {
  let s = ''; const map = []; let prevSpace = true;
  for (let i = 0; i < text.length; i++) {
    let c = text[i];
    if (/\s/.test(c)) { if (prevSpace) continue; c = ' '; prevSpace = true; } else prevSpace = false;
    if (c === '‘' || c === '’') c = "'";
    if (c === '“' || c === '”') c = '"';
    s += c.toLowerCase(); map.push(i);
  }
  map.push(text.length);
  return { s, map };
}

// ---------- Read what the clause actually says ----------
// Rules match a clause type; REFINE then looks at the wording of that clause and adjusts
// severity and explanation so we never describe a worst case the text doesn't contain.
// Returning null means "this clause is fine on closer reading" and drops the finding.
const FAULT_LIMITED = /\b(your|its|his|her|their|contractor['\u2019]s|customer['\u2019]s|user['\u2019]s)\s+(own\s+)?(unlawful|illegal|wrongful|negligen|gross\s+negligen|wilful|willful|breach|violation|misuse|misconduct|infringement)|\b(caused\s+by|resulting\s+from|to\s+the\s+extent\s+(caused\s+by|arising\s+from))\s+(your|its|the\s+indemnifying)/i;
const BROAD_SCOPE = /\b(any\s+and\s+all|regardless\s+of|whether\s+or\s+not|even\s+if|irrespective\s+of)\b/i;
const MUTUAL = /\b(each\s+party|either\s+party|both\s+parties|mutual(ly)?)\b/i;
const NOTICE_FIRST = /\b(advance|prior|reasonable)\s+notice\b|\bnotify\s+you\b|\bwill\s+(tell|inform|email)\s+you\b/i;
const AT_WILL = /\b(at\s+any\s+time|for\s+any\s+reason|without\s+(prior\s+)?(notice|cause|reason)|sole\s+discretion|with\s+or\s+without\s+cause)\b/i;
const CONDITIONAL = /\b(if|where|in\s+the\s+event)\b[^.]{0,80}\b(breach|violat|unlawful|illegal|harm|fraud|abuse|required\s+by\s+law|court\s+order)/i;
const CAPPED = /\b(limited\s+to|shall\s+not\s+exceed|will\s+not\s+exceed|up\s+to\s+(the\s+)?(amount|fees)|capped\s+at)\b/i;
const NEGATED = (re) => new RegExp('\\b(not|never|no)\\s+(\\w+\\s+){0,2}' + re, 'i');

export const REFINE = {
  broad_indemnity(t, docType, f) {
    if (MUTUAL.test(t) && FAULT_LIMITED.test(t)) return null; // mutual and fault-based: standard
    if (FAULT_LIMITED.test(t) && !BROAD_SCOPE.test(t.replace(/claims,\s*losses[^.]*/i, ''))) {
      return { ...f, title: 'Indemnity for your own breach or misuse', severity: 'medium',
        why: 'If a claim comes from your own breach, misuse or unlawful conduct, you cover their legal costs. It does not make you pay for problems you did not cause, but it is worth knowing.',
        ask: 'Make it mutual: each party indemnifies the other for claims caused by its own breach or misconduct.' };
    }
    if (FAULT_LIMITED.test(t)) {
      return { ...f, severity: docType === 'tos' ? 'medium' : 'medium',
        why: 'It is tied to your conduct, but the wording ("any and all", "regardless") may stretch it to claims you did not cause. Worth narrowing.' };
    }
    return f; // broad and not tied to your fault: the real risk
  },
  unlimited_liability(t, _d, f) { return CAPPED.test(t) ? null : f; },
  one_sided_termination(t, _d, f) { return MUTUAL.test(t) ? null : f; },
  exclusivity(t, _d, f) { return /\bnon-?\s?exclusive/i.test(t) && !/\bexclusive\s+(basis|provider)/i.test(t.replace(/non-?\s?exclusive\s+\w+/gi, '')) ? null : f; },
  withhold_payment(t, _d, f) { return NEGATED('(withhold|suspend|delay|set)').test(t) ? null : f; },
  unilateral_changes(t, docType, f) {
    if (NEGATED('(modify|amend|change|update|revise)').test(t)) return null;
    if (NOTICE_FIRST.test(t) && !/\bwithout\s+(prior\s+)?notice\b/i.test(t)) {
      return { ...f, severity: 'low', title: 'Terms can change, with notice',
        why: 'They can update the terms, but say they will notify you first. You can review the changes or stop using it.' };
    }
    return f;
  },
  account_termination(t, _d, f) {
    if (CONDITIONAL.test(t) && !AT_WILL.test(t)) {
      return { ...f, severity: 'low', title: 'Account can be suspended if you break the rules',
        why: 'They can suspend or close your account, but only for reasons like breaking the terms, legal requirements or harm to others. This is standard.' };
    }
    if (AT_WILL.test(t)) return { ...f, why: 'They can suspend or close your account at their discretion. Keep your own backups of anything important stored there.' };
    return { ...f, why: 'They can suspend or close your account. Keep your own backups of anything important stored there.' };
  },
  auto_renewal(t, _d, f) {
    const m = t.match(/\b(\d{1,3}|thirty|sixty|ninety)\s*(\(\d+\)\s*)?days['\u2019]?\s+(prior\s+)?(written\s+)?notice/i);
    if (m) return { ...f, why: `It renews by itself unless you give ${m[1].toLowerCase()} days' notice. Put that date in your calendar or ask for renewal by mutual agreement.` };
    return f;
  },
};

export function refineFinding(id, text, docType, f) {
  const fn = REFINE[id];
  return fn ? fn(text, docType, f) : f;
}

// ---------- Document type ----------
// Consumer terms of service can't be negotiated, so they get different verdicts and checks.
export function detectDocType(text) {
  const t = text.slice(0, 60000);
  const count = (re) => (t.match(re) || []).length;
  let tos = 0, contract = 0;
  if (/\bterms\s+of\s+(service|use)\b|\bterms\s+(and|&)\s+conditions\b|\buser\s+agreement\b/i.test(t)) tos += 3;
  if (/\bby\s+(accessing|using)\b[^.]{0,60}\b(services?|site|website|app|platform)\b/i.test(t)) tos += 3;
  if (/\bprivacy\s+policy\b/i.test(t)) tos += 1;
  if (/\byour\s+account\b/i.test(t)) tos += 1;
  const you = count(/\byou(r)?\b/gi), words = t.split(/\s+/).length || 1;
  if (you / words > 0.02) tos += 2;
  if (/\bIN\s+WITNESS\s+WHEREOF\b|_{5,}|\bsignature\b|\bsigned\s+by\b/i.test(t)) contract += 3;
  if (/\(\s*["\u201C](Contractor|Client|Consultant|Company|Customer|Vendor|Supplier|Licensee|Licensor|Employee|Employer|Tenant|Landlord|Party)["\u201D]\s*\)/i.test(t)) contract += 3;
  if (count(/\bthis\s+agreement\b/gi) >= 3) contract += 2;
  if (/\b(contractor|consultant|freelancer|statement\s+of\s+work|schedule\s+a|invoice)\b/i.test(t)) contract += 2;
  return tos > contract ? 'tos' : 'contract';
}

// ---------- AI findings: fixed criteria decide severity ----------
export const AI_CATEGORIES = [...RULES.map((r) => r.id), 'other'];
export const AI_KINDS = ['risk', 'definition', 'protective', 'boilerplate', 'explanation'];

const PROTECTIVE_RE = /\b(remains?\s+yours|you\s+retain|won[\u2019']?t\s+claim\s+ownership|will\s+not\s+claim\s+ownership|you\s+(can|may)\s+(appeal|export|opt\s+out|turn\s+off)|you[\u2019']?re\s+(always\s+)?free\s+to\s+stop|don[\u2019']?t\s+limit\s+liability\s+for|we[\u2019']?ll\s+provide\s+you\s+with\s+(reasonable\s+)?advance\s+notice)\b/i;
const DEFINITION_RE = /\bwhich\s+means\b|\bmeans\s+that\b|\bwhen\s+we\s+speak\s+of\b|\bis\s+defined\s+as\b/i;
const BOILERPLATE_RE = /\b(not\s+valid\s+or\s+enforceable|severab|giving\s+up\s+any\s+rights|no\s+waiver|parent\s+or\s+legal\s+guardian|united\s+nations|immunit|export\s+control|entire\s+agreement|headings\s+are|counterparts|updates?\s+automatically|automatic\s+update)\b/i;

export function classifyAIFinding(f, docType = 'contract') {
  const quote = f.quote || '';
  const kind = AI_KINDS.includes(f.kind) ? f.kind : 'risk';
  if (kind !== 'risk') return null;
  if (PROTECTIVE_RE.test(quote) || DEFINITION_RE.test(quote) || BOILERPLATE_RE.test(quote)) return null;
  const rule = RULES.find((r) => r.id === f.category && (!r.scope || r.scope === (docType === 'tos' ? 'tos' : 'contract')));
  if (rule) {
    let sev = severityFor(rule, docType);
    // High only when the quote really contains the language of that high-risk category.
    if (sev === 'high' && !rule.patterns.some((p) => new RegExp(p.source, p.flags.replace('g', '')).test(quote))) sev = 'medium';
    const refined = refineFinding(rule.id, quote, docType, { ...f, category: rule.id, severity: sev, why: f.why || rule.why, ask: rule.ask });
    if (!refined) return null;
    return { ...refined, title: f.title || refined.title };
  }
  const aiSev = ['medium', 'low'].includes(f.severity) ? f.severity : 'medium';
  return { ...f, category: 'other', severity: aiSev }; // uncategorised: never High
}

export const RISK_CRITERIA = {
  high: 'Can cost you more than the deal is worth, or limits your livelihood or rights with no ceiling (unlimited liability, broad indemnity, taking your pre-existing IP, non-compete, one-sided termination, terms that change anytime, personal guarantee).',
  medium: 'Costs you money or leverage but is bounded and usually negotiable (auto-renewal, long notice, Net 60/90, sole-discretion approval, withheld payments, exclusivity, forced arbitration, penalties). In terms of service: content licences, account suspension, changing terms, indemnity.',
  low: 'Common and mostly acceptable, but worth knowing (non-solicit, jury waiver, exclusive court location, open-ended confidentiality, no late fee).',
  ai: 'The AI finds and explains clauses. It cannot set severity: each finding is mapped to one of these fixed categories, and anything uncategorised is capped at Medium. Definitions, protective clauses and boilerplate are dropped.',
};
