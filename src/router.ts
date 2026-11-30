/** A project route carries every id its address may mean, the most literal reading first. */
export type Route = { name: 'home' } | { name: 'project'; ids: string[] } | { name: 'not-found' };

const PROJECTS = '/projects/';

/**
 * The ids an address may mean. A visitor may write the id as it is in the data or percent-encoded,
 * and the data may hold an id with "%", "/" or spaces in it, so nothing is ruled out here:
 * the address as written, then percent-decoded, then each without the white space around it,
 * then each without one closing "/". The first that is a project's id is the one meant (render.ts).
 */
function readings(written: string): string[] {
  const exact = [written];
  try {
    exact.push(decodeURIComponent(written));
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

export function startRouter(render: (route: Route) => void): void {
  const run = () => render(parseHash(window.location.hash));
  window.addEventListener('hashchange', run);
  run();
}
