/** Small line icons (24×24, stroke = currentColor). */
const P: Record<string, string> = {
  select: '<path d="M5 3.5l13 7.2-5.6 1.4 3.3 6.1-2.4 1.3-3.3-6.1L6 17.6z"/>',
  hand: '<path d="M8 13V5.5a1.5 1.5 0 013 0V11m0-6.5V4a1.5 1.5 0 013 0v7m0-5.5a1.5 1.5 0 013 0V12m0-3.5a1.5 1.5 0 013 0V15a6 6 0 01-6 6h-1.5a6 6 0 01-4.9-2.6L4.4 15a1.6 1.6 0 012.6-1.8L8 14.5"/>',
  pen: '<path d="M4 20l1.2-4.6L15.8 4.8a2.2 2.2 0 013.1 0l.3.3a2.2 2.2 0 010 3.1L8.6 18.8z"/><path d="M14 6.5l3.5 3.5"/>',
  marker: '<path d="M9.5 15.5l-3-3L15 4a2 2 0 012.8 0l2.2 2.2a2 2 0 010 2.8z"/><path d="M6.5 12.5L4 15v3h3l2.5-2.5M3 21h8"/>',
  eraser: '<path d="M8.5 20H20M4.6 15.4l8.8-8.8a2 2 0 012.8 0l3.2 3.2a2 2 0 010 2.8L13.5 18.5 9 20l-4.4-4.6z"/><path d="M9.5 10.5l6 6"/>',
  rect: '<rect x="4" y="5.5" width="16" height="13" rx="2.5"/>',
  ellipse: '<ellipse cx="12" cy="12" rx="8.5" ry="7"/>',
  arrow: '<path d="M5 19L19 5M10 5h9v9"/>',
  note: '<path d="M5 4h14v10.5L13.5 20H5z"/><path d="M13.5 20v-5.5H19"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 15.5l-4.8-4.8L7 19.5"/>',
  text: '<path d="M5 6.5V5h14v1.5M12 5v14M9 19h6"/>',
  list: '<path d="M10 7h10M10 12h10M10 17h10"/><path d="M4 7l1.3 1.3L7.5 6M4 12l1.3 1.3L7.5 11M4.5 17h2"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 010 11H11"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 000 11H13"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M9 7V4.5h6V7"/>',
  broom: '<path d="M14 4l-4.5 8M7 12.5h8l1.5 8H5.5z"/><path d="M9 16.5v4M12.5 16.5v4"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  edit: '<path d="M4 20h4L19 9a2.8 2.8 0 00-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  fit: '<path d="M4 9V5a1 1 0 011-1h4M15 4h4a1 1 0 011 1v4M20 15v4a1 1 0 01-1 1h-4M9 20H5a1 1 0 01-1-1v-4"/><rect x="8.5" y="8.5" width="7" height="7" rx="1.5"/>',
  download: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 15V4M7 8.5l5-5 5 5M5 20h14"/>',
  keyboard: '<rect x="3" y="6" width="18" height="12" rx="2.5"/><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10"/>',
  github:
    '<path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 00-1.3-3.2 4.2 4.2 0 00-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 00-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 00-.1 3.2A4.6 4.6 0 004 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21"/>',
  app: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M3.5 9h17M7 7h.01M9.5 7h.01"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.7 5.4 3.7 8.5s-1.2 5.9-3.7 8.5c-2.5-2.6-3.7-5.4-3.7-8.5S9.5 6.1 12 3.5z"/>',
  paw: '<circle cx="8" cy="7.5" r="1.8"/><circle cx="16" cy="7.5" r="1.8"/><circle cx="4.8" cy="12" r="1.6"/><circle cx="19.2" cy="12" r="1.6"/><path d="M12 11.5c-3 0-5.5 3.4-5.5 5.6 0 2.6 2.5 2.6 5.5 1.5 3 1.1 5.5 1.1 5.5-1.5 0-2.2-2.5-5.6-5.5-5.6z"/>',
};

export const icon = (name: keyof typeof P | string) =>
  `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] ?? ''}</svg>`;

/** Bug's face, for the brand mark and the favicon. */
export const BUG_FACE =
  '<svg viewBox="0 0 64 64" aria-hidden="true"><g stroke-linejoin="round"><path d="M9 31 L12.5 5 L31 18 Z" fill="#f09a4b" stroke="#f09a4b" stroke-width="4"/><path d="M55 31 L51.5 5 L33 18 Z" fill="#f09a4b" stroke="#f09a4b" stroke-width="4"/></g><path d="M15 25 L16.5 12 L25.5 18.5 Z M49 25 L47.5 12 L38.5 18.5 Z" fill="#f7b9a6"/><ellipse cx="32" cy="38" rx="26" ry="22.5" fill="#f5a352"/><path d="M25.5 17.5 v5.5 M32 16.5 v6.5 M38.5 17.5 v5.5" stroke="#e07f33" stroke-width="3.4" stroke-linecap="round"/><ellipse cx="32" cy="47" rx="10.5" ry="7" fill="#fff1dc"/><ellipse cx="21.5" cy="36.5" rx="3.8" ry="4.9" fill="#2b2420"/><ellipse cx="42.5" cy="36.5" rx="3.8" ry="4.9" fill="#2b2420"/><circle cx="22.8" cy="34.6" r="1.4" fill="#fff"/><circle cx="43.8" cy="34.6" r="1.4" fill="#fff"/><path d="M29 43 h6 l-3 3.4 z" fill="#ef8597" stroke="#ef8597" stroke-width="1.2" stroke-linejoin="round"/><path d="M32 46.4 q-1 3 -4 2.2 M32 46.4 q1 3 4 2.2" fill="none" stroke="#7a4f3a" stroke-width="1.5" stroke-linecap="round"/></svg>';
