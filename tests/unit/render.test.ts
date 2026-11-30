import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project, Site } from '../../src/data/types';
import { h } from '../../src/dom';
import { normalizeSite } from '../../src/data/normalize';
import { createRenderer, type Builders } from '../../src/render';
import { forgetPlace } from '../../src/reveal';
import { parseHash, projectHref, type Route } from '../../src/router';

const project = { key: 'p0', id: 'p1', name: 'P1' } as Project;
const site = { company: { name: 'Co' }, byId: new Map([['p1', project]]) } as unknown as Site;
let root: HTMLElement;

const ok: Builders = {
  home: () => ({ title: 'Home', node: h('section', null, h('h1', { tabIndex: -1 }, 'Home')) }),
  project: (_s, p) => ({ title: p.name, node: h('section', null, h('h1', { tabIndex: -1 }, p.name)) }),
};

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>';
  root = document.getElementById('app') as HTMLElement;
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  forgetPlace();
});

describe('createRenderer', () => {
  it('shows the load-error view when a builder throws, on first and later renders, without throwing', () => {
    const bad: Builders = { home: () => { throw new Error('boom'); }, project: () => { throw new Error('boom'); } };
    const render = createRenderer(root, site, bad);
    expect(() => render({ name: 'home' })).not.toThrow();
    expect(root.querySelector('h1')?.textContent).toBe('Content unavailable');
    expect(document.title).toBe('Content unavailable');
    expect(() => render({ name: 'project', ids: ['p1'] })).not.toThrow();
    expect(root.querySelector('h1')?.textContent).toBe('Content unavailable');
  });

  it('replaces a good view with the load-error view when a later render throws', () => {
    let fail = false;
    const render = createRenderer(root, site, {
      ...ok, home: (s) => { if (fail) throw new Error('x'); return ok.home(s); },
    });
    render({ name: 'home' });
    expect(root.querySelector('h1')?.textContent).toBe('Home');
    fail = true;
    expect(() => render({ name: 'home' })).not.toThrow();
    expect(root.querySelector('h1')?.textContent).toBe('Content unavailable');
  });

  it('renders not-found for an unknown project id and for not-found routes', () => {
    const render = createRenderer(root, site, ok);
    render({ name: 'project', ids: ['missing'] });
    expect(root.querySelector('h1')?.textContent).toBe('Page not found');
    expect(document.title).toBe('Page not found — Co');
    render({ name: 'not-found' });
    expect(root.querySelector('h1')?.textContent).toBe('Page not found');
  });

  it('sets the title and does not move focus on first load, but does on later renders', () => {
    const render = createRenderer(root, site, ok);
    render({ name: 'home' });
    expect(document.title).toBe('Home');
    expect(document.activeElement).toBe(document.body);
    render({ name: 'project', ids: ['p1'] });
    expect(document.title).toBe('P1');
    expect(document.activeElement).toBe(root.querySelector('h1'));
  });
});

describe('a project address', () => {
  // Ids outside the alphabet of the brief (a-z, 0-9, "-"): each still has a page at the address built from it.
  const ODD_IDS = ['50%', 'a%20b', 'a/b', '#/', '<b>id</b>', 'tail', 'tail/', 'Case', 'case', 'жоба қ'];
  const odd = normalizeSite({
    company: { name: 'Co' },
    projects: [...ODD_IDS, '  padded  '].map((id) => ({ id, name: `Name of ${id.trim()}` })),
  }, 'http://127.0.0.1/site.json');
  const heading = (hash: string): string | null | undefined => {
    createRenderer(root, odd, ok)(parseHash(hash));
    return root.querySelector('h1')?.textContent;
  };

  it.each(ODD_IDS)('opens the project with the id %j, written as it is in the data and percent-encoded', (id) => {
    expect(heading(`#/projects/${id}`)).toBe(`Name of ${id}`);
    expect(heading(projectHref(id))).toBe(`Name of ${id}`);
  });

  it('opens a project whose id has white space around it in the data, with or without that white space', () => {
    // The model trims the id; a browser writes the spaces of an address as %20.
    for (const hash of ['#/projects/padded', '#/projects/%20%20padded%20%20', '#/projects/  padded  ', projectHref('  padded  ')]) {
      expect(heading(hash), hash).toBe('Name of padded');
    }
  });

  it('may end in one slash, unless that slash is part of another id', () => {
    expect(heading('#/projects/case/')).toBe('Name of case');
    expect(heading('#/projects/tail/')).toBe('Name of tail/');
    expect(heading('#/projects/tail//')).toBe('Name of tail/');
    expect(heading('#/projects/case//')).toBe('Page not found');
  });

  it('of no project is not found', () => {
    for (const hash of ['#/projects/CASE', '#/projects/50', '#/projects/%E0%A4%A', '#/projects/a b c']) {
      expect(heading(hash), hash).toBe('Page not found');
    }
  });
});

describe('the place of the reader on the home page', () => {
  /** A home view with the card of the one project, as the real one marks it. */
  const withCard: Builders = {
    ...ok,
    home: () => ({
      title: 'Home',
      node: h('section', null,
        h('h1', { tabIndex: -1 }, 'Home'),
        h('article', { class: 'card', dataset: { projectKey: project.key } },
          h('h3', { class: 'card__title' }, h('a', { href: projectHref(project.id) }, project.name)))),
    }),
  };
  const scrolledTo = (): unknown[][] => vi.mocked(window.scrollTo).mock.calls;
  const lastScroll = (): unknown[] | undefined => scrolledTo().slice(-1)[0];
  const scrollPageTo = (top: number): void => {
    Object.defineProperty(window, 'scrollY', { value: top, configurable: true });
  };
  const HOME: Route = { name: 'home' };
  const PROJECT: Route = { name: 'project', ids: ['p1'] };
  const cardLink = (): Element | null => root.querySelector('.card__title a');

  afterEach(() => {
    scrollPageTo(0);
    vi.restoreAllMocks();
  });

  it('is given back on return from a project: the page where it was, focus on the card that was opened', () => {
    const render = createRenderer(root, site, withCard);
    render(HOME);
    scrollPageTo(8038);
    render(PROJECT);
    expect(lastScroll()).toEqual([0, 0]);
    scrollPageTo(300);

    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    render(HOME);
    expect(lastScroll()).toEqual([0, 8038]);
    expect(document.activeElement).toBe(cardLink());
    // Focus must not move the page off the place it was just put back to.
    expect(focus.mock.calls).toEqual([[{ preventScroll: true }]]);
  });

  it('is kept across several pages before the return', () => {
    const render = createRenderer(root, site, withCard);
    render(HOME);
    scrollPageTo(500);
    render(PROJECT);
    scrollPageTo(40);
    render({ name: 'not-found' });
    render(PROJECT);
    render(HOME);
    expect(lastScroll()).toEqual([0, 500]);
    expect(document.activeElement).toBe(cardLink());
  });

  it('is given back once: the next visit to the home page starts from its own place', () => {
    const render = createRenderer(root, site, withCard);
    render(HOME);
    scrollPageTo(500);
    render(PROJECT);
    render(HOME);
    scrollPageTo(120);
    render(PROJECT);
    render(HOME);
    expect(lastScroll()).toEqual([0, 120]);
  });

  it('is not looked for on a first load: the page starts at the top and focus is left alone', () => {
    createRenderer(root, site, withCard)(HOME);
    expect(scrolledTo()).toEqual([[0, 0]]);
    expect(document.activeElement).toBe(document.body);
  });

  it('is dropped by forgetPlace: the home page then starts at the top, focus on its heading', () => {
    const render = createRenderer(root, site, withCard);
    render(HOME);
    scrollPageTo(500);
    render(PROJECT);
    forgetPlace();
    render(HOME);
    expect(lastScroll()).toEqual([0, 0]);
    expect(document.activeElement).toBe(root.querySelector('h1'));
  });

  it('without the card that was opened, the page is put back and focus goes to the heading, without scrolling', () => {
    const render = createRenderer(root, site, { ...withCard, home: ok.home });
    render(HOME);
    scrollPageTo(500);
    render(PROJECT);
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    render(HOME);
    expect(lastScroll()).toEqual([0, 500]);
    expect(document.activeElement).toBe(root.querySelector('h1'));
    expect(focus.mock.calls).toEqual([[{ preventScroll: true }]]);
  });

  it('is not kept when the home page is shown again over itself', () => {
    const render = createRenderer(root, site, withCard);
    render(HOME);
    scrollPageTo(500);
    render(HOME);
    expect(lastScroll()).toEqual([0, 0]);
    expect(document.activeElement).toBe(root.querySelector('h1'));
  });
});

describe('an id and its own percent-encoding in one data set', () => {
  const PAIRS = ['a b', 'a%20b', '50%', '50%25'];
  const paired = normalizeSite({
    company: { name: 'Co' },
    projects: PAIRS.map((id) => ({ id, name: `Name of ${id}` })),
  }, 'http://127.0.0.1/site.json');
  const heading = (hash: string): string | null | undefined => {
    createRenderer(root, paired, ok)(parseHash(hash));
    return root.querySelector('h1')?.textContent;
  };

  it.each(PAIRS)('the link of the card of %j opens that project, not the other of its pair', (id) => {
    expect(heading(projectHref(id))).toBe(`Name of ${id}`);
  });

  it('an address written by hand is read percent-decoded first, and as written when that is no id', () => {
    expect(heading('#/projects/a b')).toBe('Name of a b');
    expect(heading('#/projects/a%20b')).toBe('Name of a b');
    // "50%" is not percent-encoding, so it can only be the id as written.
    expect(heading('#/projects/50%')).toBe('Name of 50%');
    expect(heading('#/projects/50%25')).toBe('Name of 50%');
  });
});
