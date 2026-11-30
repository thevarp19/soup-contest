import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseHash, projectHref, startRouter } from '../../src/router';

const ids = (hash: string): string[] | undefined => {
  const route = parseHash(hash);
  return route.name === 'project' ? route.ids : undefined;
};

describe('parseHash', () => {
  it('maps home forms', () => {
    expect(parseHash('')).toEqual({ name: 'home' });
    expect(parseHash('#')).toEqual({ name: 'home' });
    expect(parseHash('#/')).toEqual({ name: 'home' });
  });

  it('maps a project address to the id it names', () => {
    expect(parseHash('#/projects/soup-cli')).toEqual({ name: 'project', ids: ['soup-cli'] });
  });

  it('reads an address every way it may be meant, the percent-decoded reading first', () => {
    // Decoded first: that is the reading under which the link of every card leads to its own project.
    expect(ids('#/projects/a%20b')).toEqual(['a b', 'a%20b']);
    expect(ids('#/projects/%3Cb%3Eid%3C/b%3E')).toEqual(['<b>id</b>', '%3Cb%3Eid%3C/b%3E']);
    expect(ids('#/projects/50%2525')).toEqual(['50%25', '50%2525']);
    // Then each of those without the white space around it.
    expect(ids('#/projects/%20%20padded%20')).toEqual(['  padded ', '%20%20padded%20', 'padded']);
    // Then each without one closing slash: "/" may be part of an id, so the reading with it comes first.
    expect(ids('#/projects/soup-cli/')).toEqual(['soup-cli/', 'soup-cli']);
    expect(ids('#/projects/a/b')).toEqual(['a/b']);
    expect(ids('#/projects/#/')).toEqual(['#/', '#']);
  });

  it('keeps the literal reading of an address that is not valid percent-encoding', () => {
    expect(ids('#/projects/50%')).toEqual(['50%']);
    expect(ids('#/projects/%E0%A4%A')).toEqual(['%E0%A4%A']);
  });

  it('maps everything else to not-found', () => {
    expect(parseHash('#/projects/')).toEqual({ name: 'not-found' });
    expect(parseHash('#/projects')).toEqual({ name: 'not-found' });
    expect(parseHash('#/garbage')).toEqual({ name: 'not-found' });
  });

  it('builds project hrefs whose first reading is the id itself', () => {
    expect(projectHref('a b')).toBe('#/projects/a%20b');
    for (const id of ['soup-cli', '50%', '50%25', 'a b', 'a%20b', 'a%2520b', 'a/b', '#/', '<b>id</b>', 'tail/', 'жоба қ', '?x=1&y=2']) {
      expect(ids(projectHref(id))![0], id).toBe(id);
    }
  });
});

describe('startRouter', () => {
  const withScrollRestoration = (descriptor: PropertyDescriptor): void => {
    Object.defineProperty(window.history, 'scrollRestoration', { configurable: true, ...descriptor });
  };

  afterEach(() => {
    Reflect.deleteProperty(window.history, 'scrollRestoration');
  });

  it('renders the route of the address the page was opened with', () => {
    const render = vi.fn();
    startRouter(render);
    expect(render).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledWith(parseHash(window.location.hash));
  });

  it('takes scroll positions on Back and Forward away from the browser: the renderer sets every one', () => {
    withScrollRestoration({ value: 'auto', writable: true });
    startRouter(() => {});
    expect(window.history.scrollRestoration).toBe('manual');
  });

  it('starts all the same in a browser that does not let it', () => {
    withScrollRestoration({ get: () => 'auto', set: () => { throw new Error('denied'); } });
    const render = vi.fn();
    expect(() => startRouter(render)).not.toThrow();
    expect(render).toHaveBeenCalledTimes(1);
    Reflect.deleteProperty(window.history, 'scrollRestoration');
    expect(() => startRouter(() => {})).not.toThrow();
  });
});
