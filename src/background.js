// Opens the side panel. Holds a pending text selection in memory only (never in storage).
let pending = null;

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: 'sign-safe-selection', title: 'Check selected text with Sign-Safe', contexts: ['selection'] });
});

chrome.action.onClicked.addListener(async (tab) => {
  pending = { kind: 'page', tabId: tab.id, at: Date.now() };
  await chrome.sidePanel.open({ tabId: tab.id });
  chrome.runtime.sendMessage({ type: 'ss:pending' }).catch(() => {});
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'sign-safe-selection') return;
  pending = { kind: 'selection', tabId: tab.id, text: info.selectionText || '', at: Date.now() };
  await chrome.sidePanel.open({ tabId: tab.id });
  chrome.runtime.sendMessage({ type: 'ss:pending' }).catch(() => {});
});

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type === 'ss:take-pending') {
    const p = pending && Date.now() - pending.at < 60000 ? pending : null;
    pending = null;
    reply(p);
  }
});
