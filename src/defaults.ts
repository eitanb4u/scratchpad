/**
 * ✏️  Make it yours: this is the launcher everyone starts with.
 * Change, add or remove entries here (or just use the ✎ button on the dock in the app).
 *
 *  name  – shown when you hover the icon
 *  url   – the web address; always works, opens in a new tab
 *  app   – optional desktop app link (claude://, vscode://, notion://, discord://, ...).
 *          Clicking tries the app first. Run scripts/find-app-links.ps1 to see which
 *          app links your Windows PC has.
 *  icon  – optional emoji or 1–2 letters; leave it out to use the site's own icon
 */
import type { LaunchLink, State } from './types';
import { t } from './i18n';
import { uid } from './util';

export const DEFAULT_LINKS: Omit<LaunchLink, 'id'>[] = [
  { name: 'Claude', url: 'https://claude.ai', app: 'claude://' },
  { name: 'ChatGPT', url: 'https://chatgpt.com' },
  { name: 'Gemini', url: 'https://gemini.google.com' },
  { name: 'GitHub', url: 'https://github.com' },
  { name: 'Google Drive', url: 'https://drive.google.com' },
  { name: 'Gmail', url: 'https://mail.google.com' },
  { name: 'Cloudflare', url: 'https://dash.cloudflare.com' },
  { name: 'Spaceship', url: 'https://www.spaceship.com' },
  { name: 'Google Play Console', url: 'https://play.google.com/console' },
  { name: 'LinkedIn', url: 'https://www.linkedin.com' },
  { name: 'X', url: 'https://x.com' },
  { name: 'Instagram', url: 'https://www.instagram.com' },
  { name: 'TikTok', url: 'https://www.tiktok.com' },
];

/** A fresh Scratchpad: Bug's welcome note, a small checklist and the default launcher. */
export function freshState(lang: State['settings']['lang']): State {
  return {
    v: 1,
    items: [
      { id: uid(), kind: 'note', x: -330, y: -170, w: 240, r: -2.5, color: 'yellow', text: t.starter.welcome },
      {
        id: uid(),
        kind: 'list',
        x: 50,
        y: -140,
        w: 280,
        r: 1.5,
        color: 'white',
        title: t.starter.listTitle,
        entries: t.starter.list.map((text) => ({ id: uid(), text, done: false })),
      },
    ],
    ink: [],
    links: DEFAULT_LINKS.map((l) => ({ ...l, id: uid() })),
    camera: { x: 0, y: 0, z: 1 }, // main.ts centres the world on first run
    settings: { lang, mat: 'green', bug: 'lively', siteIcons: true },
  };
}
