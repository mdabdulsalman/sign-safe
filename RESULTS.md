# Sign-Safe System Model: baseline results

▶️ **Demo video (Session 2):** https://youtu.be/fl3WG3kqpNA

Run on 2026-12-18 · 10 documents in [`eval/docs/`](eval/docs/) · answer key [`eval/expected.json`](eval/expected.json) · temperature 0 · free tier for both models · raw numbers in [`eval/results.json`](eval/results.json).

**How each column is measured**
- **Success:** every planted risky clause was flagged (its expected phrase appears in a flagged quote). For the fair NDA (doc10), success means nothing was flagged high.
- **Valid JSON:** the reply passed [`src/llm/validate.js`](src/llm/validate.js) (valid JSON, required fields, allowed risk values, quotes copied word for word), on the first try or after one retry with the errors.
- **Latency:** seconds from sending the request to a complete, validated reply (includes the retry if there was one).
- **Resends:** if the provider was busy or cut the stream off mid-reply, the same request is sent again once. That is a provider problem, not a JSON mistake, so it does not use up the validation retry. Resends are shown in the per-document table.
- **Cost:** tokens in and out × the model's paid price. Actual cost was $0 on the free tier.

## Summary

| Model | Success | Valid JSON | Avg latency | Cost per run | Avg tokens in / out |
|---|---|---|---|---|---|
| Google Gemini · `gemini-3.5-flash-lite` | 10/10 | 10/10 first try · 10/10 after retry | 1.71 s | $0 free tier · $0.00078 at paid price | 421 / 262 |
| Groq · `qwen/qwen3.8-27b` | 10/10 | 10/10 first try · 10/10 after retry | 0.83 s | $0 free tier · $0.00176 at paid price | 543 / 332 |

## Per document

| Model | Doc | Type | Success | Valid JSON | Clauses flagged | Latency (s) | Tokens in / out | Cost (paid price) |
|---|---|---|---|---|---|---|---|---|
| Google Gemini | doc01.txt | Gym membership | ✅ | first try | 2 (expected 2) | 1.30 | 438 / 279 | $0.00083 |
| Google Gemini | doc02.txt | SaaS terms | ✅ | first try | 2 (expected 2) | 1.23 | 430 / 277 | $0.00082 |
| Google Gemini | doc03.txt | App privacy policy | ✅ | first try | 2 (expected 2) | 1.76 | 438 / 270 | $0.00081 |
| Google Gemini | doc04.txt | Freelance contract | ✅ | first try | 2 (expected 2) | 1.10 | 422 / 276 | $0.00082 |
| Google Gemini | doc05.txt | Apartment lease | ✅ | first try | 2 (expected 2) | 1.11 | 435 / 270 | $0.00081 |
| Google Gemini | doc06.txt | Job offer | ✅ | first try | 2 (expected 2) | 1.29 | 459 / 332 | $0.00097 |
| Google Gemini | doc07.txt | Online course terms | ✅ | first try | 2 (expected 2) | 1.10 | 407 / 261 | $0.00077 |
| Google Gemini | doc08.txt | Phone plan | ✅ | first try | 2 (expected 2) | 4.18 | 413 / 302 | $0.00088 |
| Google Gemini | doc09.txt | Car rental | ✅ | first try | 2 (expected 2) | 1.63 | 431 / 301 | $0.00088 |
| Google Gemini | doc10.txt | Fair NDA (no risks) | ✅ | first try | 0 (expected 0) | 2.39 | 333 / 50 | $0.00022 |
| Groq | doc01.txt | Gym membership | ✅ | first try | 3 (expected 2) | 0.90 | 562 / 443 | $0.00222 |
| Groq | doc02.txt | SaaS terms | ✅ | first try | 2 (expected 2) | 0.67 | 557 / 321 | $0.00173 |
| Groq | doc03.txt | App privacy policy | ✅ | first try | 2 (expected 2) | 0.64 | 562 / 314 | $0.00171 |
| Groq | doc04.txt | Freelance contract | ✅ | first try | 2 (expected 2) | 0.72 | 542 / 337 | $0.00178 |
| Groq | doc05.txt | Apartment lease | ✅ | first try | 2 (expected 2) | 0.67 | 559 / 266 | $0.00151 |
| Groq | doc06.txt | Job offer | ✅ | first try | 2 (expected 2) | 0.84 | 578 / 339 | $0.00182 |
| Groq | doc07.txt | Online course terms | ✅ | first try | 3 (expected 2) | 1.09 | 535 / 428 | $0.00214 |
| Groq | doc08.txt | Phone plan | ✅ | first try | 3 (expected 2) | 1.08 | 536 / 405 | $0.00205 |
| Groq | doc09.txt | Car rental | ✅ | first try | 2 (expected 2) | 0.98 | 556 / 393 | $0.00202 |
| Groq | doc10.txt | Fair NDA (no risks) | ✅ | first try | 0 (expected 0) | 0.73 | 444 / 75 | $0.00066 |

## Notes

- **Accuracy:** both models flagged all 18 planted risky clauses across the 9 risky documents (10/10 each), and neither flagged anything high in the fair NDA (doc10).
- **Speed vs cost:** Qwen on Groq was about twice as fast (0.83 s against 1.71 s on average), but about 2.3 times the cost at paid prices ($0.00176 against $0.00078 per document). On the free tier both cost $0.
- **Structured output:** both returned valid JSON on the first try for all 10 documents. Gemini had the schema enforced by the API (`responseSchema`); Qwen had it only in the prompt. Every reply is still checked by our own validator in [`src/llm/validate.js`](src/llm/validate.js): JSON, required fields, allowed risk values and word-for-word quotes.
- **What the first run taught us:** Gemini's first run scored 9/10, with only 6/10 valid on the first try. During periods of high demand (when Google also returned 503 errors), Google closed some streams mid-reply, which left the JSON cut off. The retry rescued three of them. Sign-Safe now detects a stream that ends without a finish reason and sends the same request again once, without using up the validation retry. The run above is after that fix.
- **Free-tier limits:** on Groq's free tier, Qwen allows about 1,000 output tokens a minute and 100 requests a day, so the eval paused 65 s between documents. Because every customer of the System Model shares one key, Gemini is the default for customers.
- **Limits of this test:** 10 short, made-up documents with clearly planted clauses. Next: longer real terms-of-service pages, and scoring false alarms on harmless clauses.
