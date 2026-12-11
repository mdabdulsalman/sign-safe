# Sign-Safe — Spec v1

## Problem
Freelancers, consultants and small-business owners sign contracts (client agreements, NDAs, SaaS terms, leases) without a lawyer. Lawyers cost $300+/hour, so most people skim and sign. The clauses that hurt them later are predictable: auto-renewal, one-sided termination, unlimited liability, broad indemnity, IP grabs, non-competes, long payment terms, forced arbitration.

Existing AI contract checkers send the full contract to their own servers. Many contracts are confidential (NDAs forbid sharing them with third parties), so uploading them is itself a risk.

## Product
A Chrome extension that reads a contract and, before you sign, shows:
1. An overall **risk score** (0–100) and a one-line verdict.
2. Each **red-flag clause**: the exact quote, why it matters in plain English, severity, and **safer wording to ask for**.
3. A ready-to-send **negotiation email** that requests the changes.
4. **Highlights** on the page itself, so you see the risky text in context.

## Privacy promise (hard requirements)
- P1. No Sign-Safe server exists. The extension makes no network request of its own.
- P2. Default analysis runs fully on-device: a deterministic rule engine plus Chrome's built-in Gemini Nano (Prompt API).
- P3. Cloud AI is opt-in only: the user pastes their own API key (Gemini, OpenAI or Anthropic). Text then goes directly from the browser to that provider and nowhere else. The UI must show which mode ran.
- P4. Contract text is never written to storage. Only settings (mode, provider, key) are stored, in `chrome.storage.local`.
- P5. Minimal permissions: `activeTab`, `scripting`, `storage`, `sidePanel`, `contextMenus`. No `<all_urls>` host permission. Host access only to the three AI provider APIs, and only used in BYOK mode.
- P6. No analytics, no telemetry, no remote code.

## Inputs
- The current page (any HTML contract, terms page, web doc), read only when the user clicks.
- Selected text (right-click → "Check with Sign-Safe").
- A PDF, TXT or MD file dropped into the panel (covers DocuSign / Google Docs downloads).
- Pasted text.

## Analysis pipeline
1. **Rules engine** (always runs, instant, offline): regex detectors for ~18 clause types, each with severity, explanation and safer wording.
2. **AI review** (if available): chunk the contract, ask the model for red flags as constrained JSON, keep only findings whose quote actually appears in the text (no hallucinated quotes).
3. **Merge**: de-duplicate overlapping findings, compute score.
4. **Summary**: AI one-paragraph plain-English summary when available; rules-based summary otherwise.

## Score
`score = min(100, Σ weight(severity))` with high = 25, medium = 12, low = 5. Verdict: 0–19 "Looks standard", 20–49 "A few points to review", 50+ "Please review these before signing".

## Out of scope for v1
Legal advice (shown as a disclaimer), DOCX import, editing the source document, accounts/billing.

## Acceptance checks
- A1. Sample contract in `samples/` produces ≥ 8 findings with rules only, score ≥ 50.
- A2. A benign NDA sample produces a score < 20.
- A3. Every AI finding shown has a verbatim quote present in the source text.
- A4. Extension loads in Chrome with no errors; panel works with AI unavailable.
- A5. No `fetch` to any host other than the three provider APIs exists in the code (`node tests/privacy.test.mjs`).
