# Sign-Safe 🛡️

**Spot risky contract clauses before you sign — without uploading your contract anywhere.**

▶️ **Session 2 demo (System Model with streaming and validated JSON):** https://youtu.be/fl3WG3kqpNA

▶️ **Session 1 demo:** https://youtu.be/-Fye8-oqkmU

Sign-Safe is a Chrome extension for freelancers, consultants and small-business owners. Click the icon on any contract page (or drop in a PDF) and in a second you get:

- a **risk score** and a plain-English verdict,
- every **red-flag clause** quoted and **highlighted on the page**,
- **why it matters** in one sentence, and **safer wording to ask for**,
- a one-click **negotiation email** and a downloadable report.

![Results panel](docs/screenshots/results.png)

## Why another contract checker?
Most AI contract tools upload your contract to their servers. NDAs often forbid exactly that. Sign-Safe has **no server at all**:

| Mode | What runs | What leaves your computer |
|---|---|---|
| **Private** (default) | 21 clause rules + Chrome's built-in Gemini Nano | Nothing |
| Rules only | 21 clause rules | Nothing |
| Your own key | Rules + Gemini / OpenAI / Claude with *your* API key | The text, straight to the provider you picked. Never to us. |
| **System Model** (no setup) | Gemini 3.5 Flash-Lite (default) or Qwen on Groq, with streaming and validated JSON | The text, to Google (or Groq) under the extension's own key. Avoid it for confidential contracts. |

The panel always shows what happened, for example *"Scanned on your device. Your contract never left this computer."*

AI findings are **verified**: if the model quotes text that isn't actually in the document, Sign-Safe drops it and tells you. The AI also **can't set severity**: it must file each finding under one of the fixed risk categories, and the category decides High / Medium / Low (see "How risk is rated" in the panel). Definitions, protective clauses and boilerplate are ignored.

**Contracts vs terms of service.** Sign-Safe detects whether you're looking at a negotiable contract or a consumer terms-of-service page. Contracts get negotiation advice and a ready-to-send email; terms of service get "what it means for you" and verdicts like "Worth knowing before you agree". A switch at the top corrects the guess.

## System Model: streaming, structured output and a model comparison
For people with no API key and no room for Chrome's built-in AI, the side panel has a **System Model** box ("Use the System Model" links to it).

▶️ **Demo video:** https://youtu.be/fl3WG3kqpNA

- **Streaming:** the reply appears in the panel while it arrives.
- **JSON schema:** the model must return `{ summary, clauses: [{ quote, risk, explanation, suggested_rewrite }] }` ([`src/llm/schema.js`](src/llm/schema.js)). Gemini has it enforced by the API; Qwen gets it in the prompt.
- **Validation of every reply** in our own code ([`src/llm/validate.js`](src/llm/validate.js)): valid JSON, required fields, risk is low / medium / high, and every quote is copied word for word from the document.
- **One retry:** if validation fails, the model is asked again once with the error list ([`src/llm/run.js`](src/llm/run.js)). If it fails twice, the panel says so and shows nothing made up. A busy provider or a cut-off stream is resent once without using that retry.

**Results** on a fixed set of 10 documents ([`eval/`](eval/)), full table in [RESULTS.md](RESULTS.md):

| Model | Success | Valid JSON (first try) | Avg latency | Cost per document (paid price) |
|---|---|---|---|---|
| Gemini 3.5 Flash-Lite | 10/10 | 10/10 | 1.71 s | $0.00078 |
| Qwen 3.8 27B on Groq | 10/10 | 10/10 | 0.83 s | $0.00176 |

Both run on free tiers, so actual cost was $0.

## What it catches
**Contracts:** Automatic renewal · long exit notice · one-sided termination · unlimited liability · missing liability cap · broad indemnity · IP grabs (incl. pre-existing work) · IP before payment · non-compete · non-solicit · exclusivity · Net 60/90 payment · "sole discretion" approval · withheld payments / set-off · unilateral changes · unlimited revisions · forced arbitration & class-action waiver · jury waiver · exclusive venue · penalties / early-termination fees · personal guarantees · perpetual confidentiality · no late-payment protection.

**Terms of service:** broad licence to your content · account suspension/closure · terms that change anytime · indemnity · forced arbitration · and the general checks above that apply.

## Install (developer mode)
1. Download or clone this repo.
2. Open `chrome://extensions`, turn on **Developer mode**.
3. Click **Load unpacked** and select this folder.
4. For the System Model: copy `config.example.js` to `config.js` and add a free Gemini key (aistudio.google.com) and a free Groq key (console.groq.com). `config.js` is in `.gitignore` and never committed. (A Chrome extension can't read a `.env` file without a build step, so `config.js` plays that role.)
5. Pin Sign-Safe. Open any contract page and click the shield (or press **Alt+Shift+S**).
6. Try it on `samples/freelance-agreement.html` (open the file in Chrome; allow file access for the extension in its details page).

**On-device AI:** needs Chrome 138+ and "On-device AI" enabled in `chrome://settings/ai` (16 GB RAM or a GPU with >4 GB). Without it Sign-Safe still works with its clause rules.

**PDFs, DocuSign, Google Docs:** download the document as PDF and drop it into the panel. It's read locally with the bundled pdf.js.

## Develop
```bash
npm test                      # rules, privacy guard and JSON validator tests (node only)
npm run eval                  # 10-document baseline on both System Model options → RESULTS.md
npm run eval -- report        # rebuild RESULTS.md from saved results (e.g. after a price change)
node tests/e2e/run.cjs        # loads the extension in Chromium (needs Playwright)
node tests/e2e/nano.cjs       # exercises the on-device AI path with a stand-in model
```
No build step: plain ES modules, load-unpacked straight from the repo.

```
manifest.json          MV3, minimal permissions
src/background.js      opens the side panel, context menu
src/panel/             side-panel UI
src/lib/rules.js       clause rule engine, scoring, merge, email
src/lib/ai.js          Gemini Nano + bring-your-own-key, quote verification
src/lib/page.js        read page text, draw highlights (injected on click only)
src/lib/files.js       local PDF/TXT import
src/llm/               System Model: schema, prompt, streaming calls, validator, retry
src/panel/system-model.js  System Model box in the side panel
eval/                  10 test documents, answer key, eval script, raw results
RESULTS.md             model comparison table
config.example.js      template for config.js (your keys, never committed)
docs/                  SPEC, DECISIONS, PRIVACY, BUSINESS, DEMO_SCRIPT
```

## Not legal advice
Sign-Safe flags common risks so you know what to negotiate. For large or unusual deals, ask a lawyer.

License: MIT. pdf.js is Apache-2.0 (`src/vendor/pdfjs/LICENSE`).
