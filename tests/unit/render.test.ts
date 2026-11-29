import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project, Site } from '../../src/data/types';
import { h } from '../../src/dom';
import { createRenderer, type Builders } from '../../src/render';

const project = { id: 'p1', name: 'P1' } as Project;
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
});

describe('createRenderer', () => {
  it('shows the load-error view when a builder throws, on first and later renders, without throwing', () => {
    const bad: Builders = { home: () => { throw new Error('boom'); }, project: () => { throw new Error('boom'); } };
    const render = createRenderer(root, site, bad);
    expect(() => render({ name: 'home' })).not.toThrow();
    expect(root.querySelector('h1')?.textContent).toBe('Content unavailable');
    expect(document.title).toBe('Content unavailable');
    expect(() => render({ name: 'project', id: 'p1' })).not.toThrow();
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
    render({ name: 'project', id: 'missing' });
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
    render({ name: 'project', id: 'p1' });
    expect(document.title).toBe('P1');
    expect(document.activeElement).toBe(root.querySelector('h1'));
  });
});
