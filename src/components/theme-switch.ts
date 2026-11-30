import { h } from '../dom';
import { icon } from './icons';

type Theme = 'light' | 'dark';

const STORAGE_KEY = 'theme';
const root = document.documentElement;

const isTheme = (value: unknown): value is Theme => value === 'light' || value === 'dark';

function systemTheme(): Theme {
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

/** The theme on screen: the reader's choice if there is one, otherwise the system's. */
function currentTheme(): Theme {
  const chosen = root.dataset.theme;
  return isTheme(chosen) ? chosen : systemTheme();
}

/**
 * Applies a stored choice. index.html runs the same three lines inline, before the bundle has loaded,
 * so a stored theme never flashes in after the first paint; this copy is the one the tests can reach.
 */
export function initTheme(): void {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (isTheme(stored)) root.dataset.theme = stored;
  } catch {
    /* storage is unavailable: keep following the system */
  }
}

export function themeSwitch(): HTMLElement {
  const button = h('button', { type: 'button', class: 'icon-btn theme-switch', aria: { label: 'Dark theme' } },
    icon('sun'), icon('moon'));
  const sync = () => button.setAttribute('aria-pressed', String(currentTheme() === 'dark'));
  sync();

  button.addEventListener('click', () => {
    const next: Theme = currentTheme() === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* the choice still holds for this visit */
    }
    sync();
  });

  try {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', sync);
  } catch {
    /* no media queries: the pressed state only changes on click */
  }
  return button;
}
