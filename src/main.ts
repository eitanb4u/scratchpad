import '@fontsource-variable/inter';
import '@fontsource-variable/heebo';
import './styles/tokens.css';
import './styles/base.css';
import './styles/board.css';
import './styles/items.css';
import './styles/chrome.css';
import './styles/dock.css';
import './styles/cat.css';

import { setLang, guessLang, t } from './i18n';
import { freshState } from './defaults';
import { sanitize, usedImages } from './backup';
import { init, load, on, state, flush, setSaveErrorHandler } from './store';
import { initCamera, fitAll, centreOn, apply } from './camera';
import { initBoard } from './board';
import { initItems, render as renderItems, boxes, addImages, addNote, select } from './items';
import { initInk, render as renderInk, inkBoxes } from './ink';
import { initToolbar, build as buildToolbar } from './toolbar';
import { initDock, build as buildDock } from './dock';
import { initBug, refreshBug } from './cat';
import { initUi, toast } from './ui';
import { initBoards } from './boards';
import { initPicker } from './picker';
import { cleanUp } from './images';
import { typing } from './util';

async function boot() {
  const lang = guessLang();
  setLang(lang);
  const fresh = freshState(lang);
  const saved = await load();
  // Use the saved language before upgrading old data, so a new board name comes out in it.
  const savedLang = (saved as { settings?: { lang?: unknown } } | undefined)?.settings?.lang;
  if (savedLang === 'en' || savedLang === 'he') setLang(savedLang);
  const restored = saved === undefined ? null : sanitize(saved, fresh);
  const firstRun = !restored;
  init(restored ?? fresh);
  setLang(state.settings.lang);

  const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
  const mat = $('.mat');
  const world = $('.world');

  initUi($('.toasts'));
  initCamera(mat, world);
  initItems($('.items'));
  initInk(document.querySelector<SVGSVGElement>('.ink')!);
  initBoard(mat);
  initPicker(mat);
  applySettings();

  const rebuild = () => {
    setLang(state.settings.lang);
    applySettings();
    buildToolbar();
    buildDock();
    renderItems();
    refreshBug();
  };
  initBoards();
  initToolbar($('.topbar'), rebuild);
  initDock($('.dock'));
  initBug($('.cat-layer'));

  on((why) => {
    if (why === 'camera' || why === 'settings' || why === 'links' || why === 'boards') return;
    if (why === 'board' || why === 'import') {
      select(null);
      apply(); // each board remembers where you were looking
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
        world.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
    }
    if (why !== 'ink') renderItems();
    if (['ink', 'move', 'remove', 'history', 'clear', 'import', 'board'].includes(why)) renderInk();
    if (why === 'import') buildDock();
  });

  // Pictures: drag files onto the mat, or paste them. Pasted text becomes a sticky note.
  const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
  addEventListener('dragover', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault(); // otherwise the browser would open the file instead of the Scratchpad
    const onMat = mat.contains(e.target as Node) || (e.target as HTMLElement).closest?.('.cat-layer');
    e.dataTransfer!.dropEffect = onMat ? 'copy' : 'none';
    mat.classList.toggle('is-dropping', !!onMat);
  });
  addEventListener('dragleave', (e) => {
    if (!e.relatedTarget) mat.classList.remove('is-dropping');
  });
  addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    mat.classList.remove('is-dropping');
    const files = [...(e.dataTransfer?.files ?? [])];
    if (files.length && !document.querySelector('dialog[open]')) void addImages(files, { x: e.clientX, y: e.clientY });
  });
  document.addEventListener('paste', (e) => {
    if (document.querySelector('dialog[open]')) return;
    const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
    if (files.length) {
      e.preventDefault();
      void addImages(files);
      return;
    }
    if (typing(e)) return;
    const text = e.clipboardData?.getData('text/plain').trim();
    if (text) {
      e.preventDefault();
      addNote(text.slice(0, 20000));
    }
  });

  // Pictures no board uses any more (deleted last time) can go now that no undo can bring them back.
  // Wait a bit and check the latest save too: another open tab may have just added one.
  setTimeout(async () => {
    const latest = sanitize(await load(), state);
    void cleanUp(new Set([...usedImages(state), ...(latest ? usedImages(latest) : [])]));
  }, 20000);

  setSaveErrorHandler(() => toast(t.toast.saveFailed, undefined, 8000));
  addEventListener('pagehide', () => void flush());
  document.addEventListener('visibilitychange', () => document.hidden && void flush());

  // First visit: frame the welcome notes. Later visits: right where you left off.
  if (firstRun) {
    requestAnimationFrame(() => {
      fitAll([...boxes(), ...inkBoxes()], false);
      void flush(); // save the framed camera too, not just the starter notes
    });
  } else if ((saved as { v?: unknown }).v !== 2) {
    void flush(); // saved by an older version: store it in the new shape now
  }
  if (!firstRun && !state.items.length && !state.ink.length) {
    Object.assign(state.camera, centreOn(0, 0, state.camera.z));
    apply();
  }

  document.documentElement.classList.add('is-ready');

  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

function applySettings() {
  document.documentElement.dataset.mat = state.settings.mat;
  document.querySelector<HTMLElement>('.mat')!.dataset.drop = t.image.drop;
}

void boot();
