# Decision log

| # | Date | Decision | Why |
|---|------|----------|-----|
| 1 | 2026-12-11 | Build Sign-Safe (contract red-flag checker) for EAG V4 Assignment 1 | Chosen by Salman over accessibility and freelance ideas. Crowded category, so privacy is the wedge. |
| 2 | 2026-12-11 | On-device first: rules engine + Gemini Nano; BYOK cloud is opt-in | Contracts are confidential. Competitors upload them to their servers. |
| 3 | 2026-12-11 | Rules engine always runs, AI adds on top | Works on any machine (Nano needs 16 GB RAM or a >4 GB GPU) and gives an instant result. |
| 4 | 2026-12-11 | Drop AI findings whose quote isn't verbatim in the text | Small models hallucinate; a fake quote in a legal tool destroys trust. |
| 5 | 2026-12-11 | Side panel, not popup | Popup closes on click-away; users need to read the contract and findings side by side. |
| 6 | 2026-12-11 | PDF import via bundled pdf.js | DocuSign renders pages as images and Google Docs renders to canvas, so page-text reading fails there; downloading the PDF and dropping it in works everywhere. |
| 7 | 2026-12-11 | No build step, plain ES modules | Load-unpacked straight from the repo; nothing to compile. |
| 8 | 2026-12-11 | Auto-pick the provider's newest fast model from its model list (user can override) | Model ids change every few months; hard-coding them breaks BYOK. |
| 9 | 2026-12-11 | API-host access is an *optional* permission requested when the user connects a key | Until then the extension literally cannot reach the internet, which makes the privacy claim checkable. |
| 10 | 2026-12-11 | Re-join wrapped PDF lines before analysis | PDF text breaks sentences across lines, which split clauses and hid 3 of 23 findings. |
| 11 | 2026-12-11 | The AI cannot set severity. It must pick one of the fixed categories and a kind; severity comes from the category table, High only if the quote contains that category's wording, "other" capped at Medium, rule wins on overlap | On-device AI labelled definitions and auto-update notes HIGH on a real terms page (Salman's test). Approved by Salman. |
| 12 | 2026-12-11 | Drop AI findings that are definitions, protective clauses, explanations or boilerplate (model's own label plus a phrase filter) | Same test: "royalty-free, which means…" and "your content remains yours" were flagged. Approved by Salman. |
| 13 | 2026-12-11 | Detect terms of service vs contract; ToS gets its own verdicts, no negotiation email or "Ask for", contract-only checks skipped, standard ToS clauses rated Medium, two ToS checks added, manual switch | Consumer terms can't be negotiated; "Please review these before signing" was the wrong advice. Approved by Salman. Generic signals, not site-specific. |
| 14 | 2026-12-11 | Show the rating criteria in the panel | Users should see why something is High. Approved by Salman. |
| 15 | 2026-12-11 | Gentle verdicts only: "Please review these before signing / agreeing", "A few points to review"; never "Do not sign" | Salman's standing rule: suggest, don't alarm. Guarded by a test. |
| 16 | 2026-12-11 | Each rule reads the actual clause wording (fault-limited vs broad indemnity, conditional vs at-will suspension, notice before changes, caps, mutual, negated, non-exclusive, real notice period) and explanations describe that wording | Salman spotted "even for problems you did not cause" on a clause limited to the user's own unlawful use. Fault-limited indemnity set to Medium at Salman's request. All approved by Salman. |
| 17 | 2026-12-17 | Add a "System Model" box: Gemini 3.5 Flash-Lite (default) or Qwen 3.8 27B on Groq, using the extension's own free keys from `config.js` | Session 2. Gives people with no API key and no room for Chrome's built-in AI a way in. Kept separate from the Settings screen so either can change without the other. |
| 18 | 2026-12-17 | Stream the reply into the panel; validate only the complete reply in our own code (JSON, required fields, allowed risk values, word-for-word quotes); retry once with the errors; show an error rather than an unchecked answer | Never trust a reply we did not check, even when the API enforces the schema. |
| 19 | 2026-12-17 | A busy provider (5xx) or a stream that ends without a finish reason is resent once and does not use the validation retry | In the first eval run Google cut several Gemini streams off mid-reply during high demand; that is a provider problem, not a JSON mistake. |
| 20 | 2026-12-17 | Gemini is the customer default; the model choice sits under "Technical details" | Both scored 10/10. Gemini has the schema enforced by the API, and Groq's free tier for Qwen allows only ~1,000 output tokens a minute shared by every user. |
| 21 | 2026-12-17 | Tell users the System Model sends their text to a cloud provider and to avoid it for confidential contracts | Sign-Safe's promise is that contracts stay on the device; this mode is the one exception, and Google's free tier may use inputs to improve its products. |
