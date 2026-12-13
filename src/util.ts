export const uid = () =>
  typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID().slice(0, 13)
    : Math.random().toString(36).slice(2, 15);

export const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;

/** Tiny DOM helper: h('div', { class: 'x', onclick }, child, 'text'). */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, unknown> = {},
  ...children: (Node | string | null | undefined | false)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else if (k === 'html') el.innerHTML = String(v);
    else if (k in el && typeof v !== 'string') (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c != null && c !== false) el.append(c);
  return el;
}

/** Is the user typing in a field right now? (Keyboard shortcuts step aside.) */
export const typing = (e: Event) => {
  const el = e.target as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
};

/** Normalise "gmail.com" → "https://gmail.com". Returns null when it can't be a web address. */
export function normaliseUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (!u.hostname.includes('.') && u.hostname !== 'localhost') return null;
    return u.href;
  } catch {
    return null;
  }
}

/** App links are any non-web scheme: claude://, vscode://, mailto:, ms-settings: … */
export function normaliseAppLink(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  const m = /^([a-z][a-z0-9+.-]*):/i.exec(s);
  if (!m) return /^[a-z][a-z0-9+.-]*$/i.test(s) ? `${s}://` : null; // "claude" → "claude://"
  const scheme = m[1]!.toLowerCase();
  if (['http', 'https', 'javascript', 'data', 'file', 'blob', 'vbscript'].includes(scheme)) return null;
  return s;
}

/**
 * Put `el` right after `prev` (or first) inside `parent`, touching the DOM only when it's
 * out of place. Moving a node blurs any field inside it, so never move what's already right.
 */
export function keepOrder(parent: Element, el: Element, prev: Element | null) {
  const want = prev ? prev.nextSibling : parent.firstChild;
  if (want !== el) parent.insertBefore(el, want);
}
