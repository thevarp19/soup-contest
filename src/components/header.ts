import { hasAbout } from '../data/about';
import type { Site } from '../data/types';
import { h } from '../dom';
import { parseHash } from '../router';
import { themeSwitch } from './theme-switch';

const onHome = (): boolean => parseHash(window.location.hash).name === 'home';

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** Scrolls to a section of the home view and moves focus there; does nothing if it is not on the page. */
function reveal(id: string, smooth: boolean): void {
  const target = document.getElementById(id);
  if (!target) return;
  target.scrollIntoView({ behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'auto', block: 'start' });
  if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
  target.focus({ preventScroll: true });
}

/**
 * The hash belongs to the router, so sections are reached by script, not by "#id" links.
 * From another route: go home first, then scroll once the router has rendered it
 * (this listener is added after the router's, so it runs after the render).
 */
function goToSection(id: string): void {
  if (onHome()) {
    reveal(id, true);
    return;
  }
  window.addEventListener('hashchange', () => reveal(id, false), { once: true });
  window.location.hash = '#/';
}

function navButton(label: string, sectionId: string): HTMLElement {
  return h('button', { type: 'button', class: 'nav-link', on: { click: () => goToSection(sectionId) } }, label);
}

/**
 * Company name as a text wordmark, section controls and the theme switch.
 * A control exists only when the home view has that section, so none is ever dead.
 */
export function siteHeader(site: Site): HTMLElement {
  const controls: HTMLElement[] = [];
  if (site.projects.length > 0) controls.push(navButton('Projects', 'projects'));
  if (hasAbout(site.company)) controls.push(navButton('About', 'about'));

  const wordmark = h('a', {
    class: 'wordmark', href: '#/', dir: 'auto',
    on: { click: () => { if (onHome()) window.scrollTo(0, 0); } },
  }, site.company.name);

  return h('header', { class: 'site-header' },
    h('div', { class: 'container site-header__inner' },
      wordmark,
      h('div', { class: 'site-header__actions' },
        controls.length > 0 && h('nav', { class: 'site-nav', aria: { label: 'Sections' } }, controls),
        themeSwitch(),
      ),
    ),
  );
}
