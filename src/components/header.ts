import { hasAbout } from '../data/about';
import type { Site } from '../data/types';
import { h, text } from '../dom';
import { forgetPlace, reveal } from '../reveal';
import { parseHash } from '../router';
import { themeSwitch } from './theme-switch';

const onHome = (): boolean => parseHash(window.location.hash).name === 'home';

/** Reveals a section of the home view; does nothing if it is not on the page. */
function revealSection(id: string, smooth: boolean): void {
  const target = document.getElementById(id);
  if (target) reveal(target, smooth);
}

/**
 * The hash belongs to the router, so sections are reached by script, not by "#id" links.
 * From another route: go home first, then scroll once the router has rendered it
 * (this listener is added after the router's, so it runs after the render).
 * The control names where to go, so the place the reader left on the home page is not returned to.
 */
function goToSection(id: string): void {
  if (onHome()) {
    revealSection(id, true);
    return;
  }
  forgetPlace();
  window.addEventListener('hashchange', () => revealSection(id, false), { once: true });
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

  const wordmark = text('a', {
    class: 'wordmark', href: '#/', attrs: { translate: 'no' },
    // Always the top of the home page: from another route, not the place the reader left on it.
    on: { click: () => (onHome() ? window.scrollTo(0, 0) : forgetPlace()) },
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
