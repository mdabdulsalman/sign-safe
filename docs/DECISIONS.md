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
