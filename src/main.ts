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
import { sanitize } from './backup';
import { init, load, on, state, flush, setSaveErrorHandler } from './store';
import { initCamera, fitAll, centreOn, apply } from './camera';
import { initBoard } from './board';
import { initItems, render as renderItems, boxes } from './items';
import { initInk, render as renderInk, inkBoxes } from './ink';
import { initToolbar, build as buildToolbar } from './toolbar';
import { initDock, build as buildDock } from './dock';
import { initBug, refreshBug } from './cat';
import { initUi, toast } from './ui';

async function boot() {
  const lang = guessLang();
  setLang(lang);
  const fresh = freshState(lang);
  const saved = await load();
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
  applySettings();

  const rebuild = () => {
    setLang(state.settings.lang);
    applySettings();
    buildToolbar();
    buildDock();
    renderItems();
    refreshBug();
  };
  initToolbar($('.topbar'), rebuild);
  initDock($('.dock'));
  initBug($('.cat-layer'));

  on((why) => {
    if (why === 'camera' || why === 'settings' || why === 'links') return;
    if (why !== 'ink') renderItems();
    if (why === 'ink' || why === 'history' || why === 'clear' || why === 'import') renderInk();
    if (why === 'import') buildDock();
  });

  setSaveErrorHandler(() => toast(t.toast.saveFailed, undefined, 8000));
  addEventListener('pagehide', () => void flush());
  document.addEventListener('visibilitychange', () => document.hidden && void flush());

  // First visit: frame the welcome notes. Later visits: right where you left off.
  if (firstRun) {
    requestAnimationFrame(() => {
      fitAll([...boxes(), ...inkBoxes()], false);
      void flush(); // save the framed camera too, not just the starter notes
    });
  } else if (!state.items.length && !state.ink.length) {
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
}

void boot();
