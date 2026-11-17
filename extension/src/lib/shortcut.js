// Keyboard shortcut for the BoilerBoard sidebar on Brightspace pages:
// Ctrl+B on Windows/Linux/ChromeOS, ⌘B on Mac (Ctrl+B also works on Mac).
// It never fires while you are typing, so Ctrl+B / ⌘B still mean "bold" in Brightspace's editors.

export const isMacPlatform = (nav = globalThis.navigator) =>
  /mac|iphone|ipad/i.test(nav?.userAgentData?.platform || nav?.platform || nav?.userAgent || '');

export const shortcutLabel = (mac = isMacPlatform()) => (mac ? '⌘B' : 'Ctrl+B');

/** True for the sidebar shortcut: B with Ctrl (or ⌘ on a Mac), and no Shift or Alt. */
export function isSidebarShortcut(e, mac = isMacPlatform()) {
  if (!e || e.repeat || e.shiftKey || e.altKey) return false;
  if ((e.key || '').toLowerCase() !== 'b' && e.code !== 'KeyB') return false;
  return mac ? (e.metaKey || e.ctrlKey) : (e.ctrlKey && !e.metaKey);
}

/** True when the key press is going into something you type in (input, textarea, rich-text editor). */
export function isTyping(path) {
  for (const n of path || []) {
    if (!n || n.nodeType !== 1) continue;
    if (n.isContentEditable) return true;
    const tag = String(n.tagName || '').toLowerCase();
    if (tag === 'textarea' || tag === 'select') return true;
    if (tag === 'input' && !/^(button|checkbox|radio|submit|reset|range|color|file|image)$/i.test(n.type || '')) return true;
    if (/^(textbox|searchbox|combobox)$/i.test(n.getAttribute?.('role') || '')) return true;
  }
  return false;
}
