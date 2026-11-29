import type { Site } from '../data/types';
import { h } from '../dom';
import { siteFooter } from './footer';
import { siteHeader } from './header';

export interface Shell { root: HTMLElement; main: HTMLElement }

function mainRegion(): HTMLElement {
  return h('main', { id: 'main', class: 'site-main', tabIndex: -1 });
}

/** The page frame: skip control, header, the <main> that views render into, footer. */
export function appShell(site: Site): Shell {
  const main = mainRegion();
  // A button, not an "#main" link: the hash belongs to the router.
  const skip = h('button', { type: 'button', class: 'skip-link', on: { click: () => main.focus() } }, 'Skip to content');
  return { root: h('div', { class: 'shell' }, skip, siteHeader(site), main, siteFooter(site.company)), main };
}

/** The frame used when there is no site data to build a header or footer from. */
export function bareShell(): Shell {
  const main = mainRegion();
  return { root: h('div', { class: 'shell' }, main), main };
}
