import { beforeEach, describe, expect, it, vi } from 'vitest';
import { icon, linkIcon } from '../../src/components/icons';
import { appShell, bareShell } from '../../src/components/shell';
import { statusBadge } from '../../src/components/status-badge';
import { hasAbout } from '../../src/data/about';
import { normalizeSite } from '../../src/data/normalize';
import type { Site } from '../../src/data/types';
import { forgetPlace, keepPlace, returnToPlace } from '../../src/reveal';

const LONG_NAME = 'W'.repeat(60);

function site(company: Record<string, unknown>, projects: unknown[] = []): Site {
  return normalizeSite({ company, projects }, 'http://localhost/site.json');
}

/** A site whose home view has both sections, so the header has both controls. */
const fullSite = (): Site => site({ name: 'Acme', about: 'We make things.' }, [{ id: 'p1', name: 'P1' }]);

/** Sets the hash and waits for its hashchange, so no stale event leaks into what follows. */
function setHash(hash: string): Promise<void> {
  if (window.location.hash === hash) return Promise.resolve();
  return new Promise((resolve) => {
    window.addEventListener('hashchange', () => resolve(), { once: true });
    window.location.hash = hash;
  });
}

function mount(s: Site): HTMLElement {
  const { root } = appShell(s);
  document.body.replaceChildren(root);
  return root;
}

const navButton = (root: HTMLElement, label: string): HTMLButtonElement =>
  [...root.querySelectorAll<HTMLButtonElement>('.site-nav button')].find((b) => b.textContent === label)!;

const navLabels = (root: HTMLElement): (string | null)[] =>
  [...root.querySelectorAll('.site-nav button')].map((b) => b.textContent);

beforeEach(async () => {
  await setHash('');
  Element.prototype.scrollIntoView = vi.fn();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

describe('appShell', () => {
  it('frames a <main id="main"> with a header and a footer that carry the company name as text', () => {
    const { root, main } = appShell(site({ name: '<b>Acme</b> & Co' }));
    expect(main.tagName).toBe('MAIN');
    expect(main.id).toBe('main');
    expect([...root.children].map((el) => el.tagName)).toEqual(['BUTTON', 'HEADER', 'MAIN', 'FOOTER']);
    const wordmark = root.querySelector('header a.wordmark')!;
    expect(wordmark.textContent).toBe('<b>Acme</b> & Co');
    expect(wordmark.getAttribute('href')).toBe('#/');
    expect(root.querySelector('footer')!.textContent).toContain('<b>Acme</b> & Co');
    expect(root.querySelector('b')).toBeNull();
  });

  it('keeps a 60-character unbroken name whole in the wordmark', () => {
    expect(mount(site({ name: LONG_NAME })).querySelector('.wordmark')!.textContent).toBe(LONG_NAME);
  });

  it('uses buttons, never hash links, for the section controls and the skip control', () => {
    const root = mount(fullSite());
    expect(navLabels(root)).toEqual(['Projects', 'About']);
    const hrefs = [...root.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['#/']);
  });

  it('the skip control moves focus to main', () => {
    const root = mount(site({ name: 'Acme' }));
    root.querySelector<HTMLButtonElement>('.skip-link')!.click();
    expect(document.activeElement).toBe(root.querySelector('main'));
  });

  it('footer shows email and links, and renders an unsafe link as text with no anchor', () => {
    const root = mount(site({
      name: 'Acme',
      contact: { email: 'hello@acme.example' },
      links: [
        { kind: 'github', label: 'Code', url: 'https://example.com/acme' },
        { kind: 'site', label: 'Bad', url: 'javascript:alert(1)' },
      ],
    }));
    const footer = root.querySelector('footer')!;
    expect([...footer.querySelectorAll('a')].map((a) => a.getAttribute('href')))
      .toEqual(['mailto:hello@acme.example', 'https://example.com/acme']);
    expect(footer.querySelector('a[href^="https"]')!.getAttribute('rel')).toBe('noopener noreferrer');
    expect(footer.textContent).toContain('Bad javascript:alert(1)');
  });

  it('footer with only a company name has no list and no empty element', () => {
    const footer = mount(site({ name: 'Acme' })).querySelector('footer')!;
    expect(footer.querySelector('ul')).toBeNull();
    for (const el of footer.querySelectorAll('*')) expect(el.textContent!.trim()).not.toBe('');
    expect(footer.textContent).not.toMatch(/null|undefined/);
  });
});

describe('hasAbout', () => {
  it('is true when the company has about text, an email or links, and false otherwise', () => {
    expect(hasAbout(site({ name: 'Acme' }).company)).toBe(false);
    expect(hasAbout(site({ name: 'Acme', about: '  ', contact: {}, links: [] }).company)).toBe(false);
    expect(hasAbout(site({ name: 'Acme', about: 'We make things.' }).company)).toBe(true);
    expect(hasAbout(site({ name: 'Acme', contact: { email: 'not an address' } }).company)).toBe(true);
    expect(hasAbout(site({ name: 'Acme', links: [{ label: 'Code', url: 'https://example.com' }] }).company)).toBe(true);
  });
});

describe('section controls', () => {
  it('exist only for sections the home view will have', () => {
    expect(navLabels(mount(fullSite()))).toEqual(['Projects', 'About']);
    expect(navLabels(mount(site({ name: 'Acme' }, [{ id: 'p1', name: 'P1' }])))).toEqual(['Projects']);
    expect(navLabels(mount(site({ name: 'Acme', contact: { email: 'hello@acme.example' } })))).toEqual(['About']);
  });

  it('with neither section there is no navigation element at all', () => {
    const root = mount(site({ name: 'Acme' }));
    expect(root.querySelector('nav')).toBeNull();
    expect(root.querySelector('.theme-switch')).not.toBeNull();
  });

  it('on home: scroll to the section and focus it', () => {
    const root = mount(fullSite());
    const about = document.createElement('section');
    about.id = 'about';
    root.querySelector('main')!.appendChild(about);

    navButton(root, 'About').click();
    expect(about.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(about);
    expect(window.location.hash).toBe('');
  });

  it('on home without the section: do nothing, silently', () => {
    const root = mount(fullSite());
    expect(() => navButton(root, 'Projects').click()).not.toThrow();
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
  });

  it('on another route: go home first, then scroll after the route has changed', async () => {
    await setHash('#/projects/p1');
    const root = mount(fullSite());
    // stands in for the router: it renders the home view on hashchange, before the control scrolls
    window.addEventListener('hashchange', () => {
      const projects = document.createElement('section');
      projects.id = 'projects';
      root.querySelector('main')!.appendChild(projects);
    }, { once: true });

    navButton(root, 'Projects').click();
    expect(window.location.hash).toBe('#/');
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    await new Promise<void>((resolve) => window.addEventListener('hashchange', () => resolve(), { once: true }));
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(document.activeElement?.id).toBe('projects');
  });
});

describe('header controls and the place the reader left on the home page', () => {
  /** Whether a place is still remembered; asking takes it. */
  const placeKept = (): boolean => returnToPlace(document.createElement('div'));

  /** jsdom follows a "#/" link a moment after the click: waited for, so the change does not land in the next test. */
  const routeChanged = (): Promise<void> =>
    new Promise((resolve) => window.addEventListener('hashchange', () => resolve(), { once: true }));

  beforeEach(() => forgetPlace());

  it('the wordmark, on another route, leads to the top of the home page: the place is dropped', async () => {
    await setHash('#/projects/p1');
    const root = mount(fullSite());
    keepPlace('p0');
    root.querySelector<HTMLElement>('.wordmark')!.click();
    expect(placeKept()).toBe(false);
    await routeChanged();
  });

  it('the wordmark, on the home page, scrolls to the top', async () => {
    const root = mount(fullSite());
    root.querySelector<HTMLElement>('.wordmark')!.click();
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
    await routeChanged();
  });

  it('a section control, on another route, leads to its section: the place is dropped', async () => {
    await setHash('#/projects/p1');
    const root = mount(fullSite());
    keepPlace('p0');
    navButton(root, 'About').click();
    expect(placeKept()).toBe(false);
    await routeChanged();
  });

  it('nothing else drops it', () => {
    const root = mount(fullSite());
    keepPlace('p0');
    root.querySelector<HTMLElement>('.theme-switch')!.click();
    root.querySelector<HTMLElement>('.skip-link')!.click();
    expect(placeKept()).toBe(true);
  });
});

describe('bareShell', () => {
  it('is a frame with only the main region', () => {
    const { root, main } = bareShell();
    expect(main.id).toBe('main');
    expect([...root.children]).toEqual([main]);
  });
});

describe('statusBadge', () => {
  it('shows icon, label and the note as separate text', () => {
    const el = statusBadge({ kind: 'beta', key: 'beta', label: 'Beta', note: 'Invite only' });
    const badge = el.querySelector('.badge')!;
    expect(badge.getAttribute('data-status')).toBe('beta');
    expect(badge.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
    expect(badge.textContent).toBe('Beta');
    expect(el.querySelector('.status__note')!.textContent).toBe('Invite only');
  });

  it('shows an unknown status exactly as given, as text, and no note element without a note', () => {
    const el = statusBadge({ kind: 'other', key: '<i>sunset</i>', label: '<i>sunset</i>', note: undefined });
    expect(el.textContent).toBe('<i>sunset</i>');
    expect(el.querySelector('i')).toBeNull();
    expect(el.querySelector('.status__note')).toBeNull();
  });
});

describe('icons', () => {
  it('icon() builds a decorative inline svg', () => {
    const svg = icon('search');
    expect(svg.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.querySelectorAll('path').length).toBeGreaterThan(0);
  });

  it('linkIcon() falls back to a generic icon for unknown kinds', () => {
    const d = (svg: SVGElement) => [...svg.querySelectorAll('path')].map((p) => p.getAttribute('d')).join();
    expect(d(linkIcon('GitHub'))).toBe(d(icon('github')));
    for (const kind of ['other', '', 'constructor', '__proto__']) expect(d(linkIcon(kind))).toBe(d(icon('link')));
  });
});
