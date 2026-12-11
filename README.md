# Sign-Safe 🛡️

**Spot risky contract clauses before you sign — without uploading your contract anywhere.**

▶️ **Demo video:** https://youtu.be/-Fye8-oqkmU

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

The panel always shows what happened, for example *"Scanned on your device. Your contract never left this computer."*

AI findings are **verified**: if the model quotes text that isn't actually in the document, Sign-Safe drops it and tells you. The AI also **can't set severity**: it must file each finding under one of the fixed risk categories, and the category decides High / Medium / Low (see "How risk is rated" in the panel). Definitions, protective clauses and boilerplate are ignored.

**Contracts vs terms of service.** Sign-Safe detects whether you're looking at a negotiable contract or a consumer terms-of-service page. Contracts get negotiation advice and a ready-to-send email; terms of service get "what it means for you" and verdicts like "Worth knowing before you agree". A switch at the top corrects the guess.

## What it catches
**Contracts:** Automatic renewal · long exit notice · one-sided termination · unlimited liability · missing liability cap · broad indemnity · IP grabs (incl. pre-existing work) · IP before payment · non-compete · non-solicit · exclusivity · Net 60/90 payment · "sole discretion" approval · withheld payments / set-off · unilateral changes · unlimited revisions · forced arbitration & class-action waiver · jury waiver · exclusive venue · penalties / early-termination fees · personal guarantees · perpetual confidentiality · no late-payment protection.

**Terms of service:** broad licence to your content · account suspension/closure · terms that change anytime · indemnity · forced arbitration · and the general checks above that apply.

## Install (developer mode)
1. Download or clone this repo.
2. Open `chrome://extensions`, turn on **Developer mode**.
3. Click **Load unpacked** and select this folder.
4. Pin Sign-Safe. Open any contract page and click the shield (or press **Alt+Shift+S**).
5. Try it on `samples/freelance-agreement.html` (open the file in Chrome; allow file access for the extension in its details page).

**On-device AI:** needs Chrome 138+ and "On-device AI" enabled in `chrome://settings/ai` (16 GB RAM or a GPU with >4 GB). Without it Sign-Safe still works with its clause rules.

**PDFs, DocuSign, Google Docs:** download the document as PDF and drop it into the panel. It's read locally with the bundled pdf.js.

## Develop
```bash
npm test                      # rules + privacy guard tests (node only)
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
docs/                  SPEC, DECISIONS, PRIVACY, BUSINESS, DEMO_SCRIPT
```

## Not legal advice
Sign-Safe flags common risks so you know what to negotiate. For large or unusual deals, ask a lawyer.

License: MIT. pdf.js is Apache-2.0 (`src/vendor/pdfjs/LICENSE`).
