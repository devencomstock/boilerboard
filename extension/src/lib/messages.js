// Messages between pages/content scripts and the service worker.
// Every message is validated: it must come from this extension and have a known shape.
// Bump when the background worker gains something the pages rely on. Pages compare it with the
// worker's: Chrome keeps running the old worker until the extension is reloaded on its card.
export const CODE_REV = 3;

export const MESSAGES = {
  refresh: (m) => typeof m.manual === 'boolean',
  'open-options': () => true,
  'open-url': (m) => typeof m.url === 'string' && m.url.length < 2000,
  'open-panel': () => true,
  'recompute': () => true,
  status: () => true,
};

/** Service-worker side check. Rejects anything not sent by this extension or malformed. */
export function validateMessage(msg, sender, selfId) {
  if (!sender || sender.id !== selfId) return false;
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return false;
  if (typeof msg.type !== 'string' || !Object.hasOwn(MESSAGES, msg.type)) return false;
  if (Object.keys(msg).length > 6) return false;
  try { return MESSAGES[msg.type](msg) === true; } catch { return false; }
}

/** Send a message to the service worker; resolves to its reply (or null outside the extension). */
export async function send(type, payload = {}) {
  if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return null;
  try { return await chrome.runtime.sendMessage({ type, ...payload }); } catch { return null; }
}
