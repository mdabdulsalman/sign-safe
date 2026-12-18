// Copy this file to config.js and fill in your own keys. config.js is never committed.
export const KEYS = {
  gemini: "PASTE_YOUR_GEMINI_KEY",
  groq:   "PASTE_YOUR_GROQ_KEY",
};

export const MODELS = {
  gemini: "gemini-3.5-flash-lite",
  groq:   "qwen/qwen3.8-27b",
};

// Paid list price in USD per 1M tokens (you pay $0 on the free tier). Used for the cost column.
export const PRICES = {
  gemini: { in: 0.30, out: 2.50 },  // Google AI Studio pricing, paid tier, Dec 2026
  groq:   { in: 0.80, out: 4.00 },  // console.groq.com/docs/models, Dec 2026
};