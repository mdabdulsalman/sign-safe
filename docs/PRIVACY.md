# Sign-Safe privacy policy

**Short version: Sign-Safe never sees your contracts. There is no Sign-Safe server.**

- **What we collect:** nothing. No account, analytics, telemetry, crash reports or remote code.
- **Contract text:** read only when you click the Sign-Safe icon, use the right-click menu, drop a file or paste text. It is held in memory while the side panel is open and is never written to disk or extension storage.
- **On-device analysis (default):** clause rules and Chrome's built-in Gemini Nano run on your computer. Nothing is sent over the network.
- **Your-own-key mode (opt-in):** if you add an API key, the contract text is sent directly from your browser to the provider you chose (Google, OpenAI or Anthropic) under your own account and their terms. Chrome asks your permission before Sign-Safe can reach that one provider. You can remove the key at any time with "Forget key".
- **Stored settings:** your chosen mode, provider, model, optional name for emails, and API key (if you added one), in Chrome's local extension storage on this device only.
- **Permissions:** `activeTab` and `scripting` (read and highlight the page you clicked on), `sidePanel`, `contextMenus`, `storage` (settings). No access to all websites.

These promises are checked by automated tests in `tests/privacy.test.mjs`.
