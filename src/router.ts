import { watchTraversals } from './reveal';

/** A project route carries every id its address may mean, the likeliest reading first. */
export type Route = { name: 'home' } | { name: 'project'; ids: string[] } | { name: 'not-found' };

const PROJECTS = '/projects/';

/**
 * The ids an address may mean. A visitor may write the id as it is in the data or percent-encoded,
 * and the data may hold an id with "%", "/" or spaces in it, so nothing is ruled out here.
 * The percent-decoded reading comes first: decoding what projectHref() encoded always gives the id back,
 * so the link of a card opens its own project even when another id looks like its encoding ("a b" and
 * "a%20b"). Then the address as written ("50%" is an id, not an encoding), then each of the two without
 * the white space around it, then each without one closing "/".
 * The first that is a project's id is the one meant (render.ts).
 */
function readings(written: string): string[] {
  const exact = [written];
  try {
    exact.unshift(decodeURIComponent(written));
  } catch {
    /* not percent-encoding: the address stands as written */
  }
  const trimmed = [...exact, ...exact.map((id) => id.trim())];
  const unslashed = trimmed.map((id) => (id.endsWith('/') ? id.slice(0, -1) : id));
  return [...new Set([...trimmed, ...unslashed])].filter((id) => id !== '');
}

export function parseHash(hash: string): Route {
  const path = hash.startsWith('#') ? hash.slice(1) : hash;
  if (path === '' || path === '/') return { name: 'home' };
  if (!path.startsWith(PROJECTS) || path.length === PROJECTS.length) return { name: 'not-found' };
  return { name: 'project', ids: readings(path.slice(PROJECTS.length)) };
}

export function projectHref(id: string): string {
  return '#' + PROJECTS + encodeURIComponent(id);
}

/**
 * The renderer puts every view where it belongs: a project page at its top, the home page where the
 * reader left it. On Back and Forward the browser would also restore a scroll position of its own, and
 * it does so before the route change is reported, so the place kept for the home page would be measured
 * on a page already moved. It is told to leave scrolling to the page.
 */
function ownScrollPositions(): void {
  try {
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
  } catch {
    /* a browser that does not allow it keeps its own way */
  }
}

export function startRouter(render: (route: Route) => void): void {
  ownScrollPositions();
  watchTraversals();
  const run = () => render(parseHash(window.location.hash));
  window.addEventListener('hashchange', run);
  run();
}
