import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h } from '../../src/dom';
import { keepPlace, returnToPlace, reveal, watchTraversals } from '../../src/reveal';

/** A section as the home page builds one: a heading, then content. `hidden` sections are those a filter has emptied. */
const section = (title: string, hidden = false): HTMLElement => {
  const el = h('section', null, h('h2', null, title), h('p', null, 'Content'));
  el.hidden = hidden;
  return el;
};

const landed = (root: ParentNode): (string | null)[] =>
  [...root.querySelectorAll('[data-landed]')].map((el) => el.textContent);

const reducedMotion = (on: boolean): void => {
  window.matchMedia = ((query: string) => ({ matches: on && query.includes('reduce') })) as unknown as typeof window.matchMedia;
};

beforeEach(() => {
  vi.useFakeTimers();
  Element.prototype.scrollIntoView = vi.fn();
  reducedMotion(false);
});

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('reveal', () => {
  it('scrolls to the target and moves focus there without a second scroll', () => {
    const target = section('Beta');
    document.body.append(target);
    const focus = vi.spyOn(target, 'focus');
    reveal(target);
    expect(target.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(target.tabIndex).toBe(-1);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    reveal(target, false);
    expect(target.scrollIntoView).toHaveBeenLastCalledWith({ behavior: 'auto', block: 'start' });
  });

  it('marks the heading of the target for a moment, so the eye finds where the page landed', () => {
    const target = section('Beta');
    document.body.append(section('Released'), target);
    reveal(target);
    expect(landed(document)).toEqual(['Beta']);
    // The fade in the style sheet takes 1.8 s; the mark is off a little after it.
    vi.advanceTimersByTime(1800);
    expect(landed(document)).toEqual(['Beta']);
    vi.advanceTimersByTime(200);
    expect(landed(document)).toEqual([]);
  });

  it('marks the first heading that is on the page when the target holds several sections', () => {
    const projects = h('section', null, section('Released', true), section('Beta'), section('Archived'));
    document.body.append(projects);
    reveal(projects);
    expect(landed(document)).toEqual(['Beta']);
  });

  it('a second jump while the heading is marked changes nothing; a later one marks it again', () => {
    const target = section('Beta');
    document.body.append(target);
    reveal(target);
    vi.advanceTimersByTime(1500);
    reveal(target);
    vi.advanceTimersByTime(500);
    expect(landed(document)).toEqual([]);
    reveal(target);
    expect(landed(document)).toEqual(['Beta']);
    vi.advanceTimersByTime(2000);
    expect(landed(document)).toEqual([]);
  });

  it('marks nothing, and does not scroll smoothly, under prefers-reduced-motion', () => {
    reducedMotion(true);
    const target = section('Beta');
    document.body.append(target);
    reveal(target);
    expect(landed(document)).toEqual([]);
    expect(target.scrollIntoView).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' });
  });

  it('a target without a heading is only scrolled to', () => {
    const target = h('section', null, h('p', null, 'Content'));
    document.body.append(target);
    expect(() => reveal(target)).not.toThrow();
    expect(landed(document)).toEqual([]);
  });
});

describe('the place on the home page, on Back and Forward', () => {
  /** WebKit, on Forward, has already moved the page to the entry's top when the route change is reported. */
  const traverse = (hash: string, from: number, to: number): void => {
    window.history.replaceState(null, '', hash);
    window.scrollY = from;
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.scrollY = to;
  };
  const home = (): HTMLElement => h('div', null, h('h1', null, 'Company'));

  beforeEach(() => {
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
    watchTraversals();
  });

  afterEach(() => {
    window.history.replaceState(null, '', '#/');
    window.scrollY = 0;
  });

  it('is measured before the browser moved the page', () => {
    traverse('#/projects/a', 8000, 0);
    keepPlace('a');
    expect(returnToPlace(home())).toBe(true);
    expect(window.scrollTo).toHaveBeenCalledWith(0, 8000);
  });

  it('is measured now when the last traversal was to another address', () => {
    traverse('#/projects/b', 8000, 0);
    window.history.replaceState(null, '', '#/projects/a');
    window.scrollY = 500;
    keepPlace('a');
    returnToPlace(home());
    expect(window.scrollTo).toHaveBeenCalledWith(0, 500);
  });
});
