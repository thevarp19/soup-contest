export type Route = { name: 'home' } | { name: 'project'; id: string } | { name: 'not-found' };

export function parseHash(hash: string): Route {
  const path = hash.startsWith('#') ? hash.slice(1) : hash;
  if (path === '' || path === '/') return { name: 'home' };
  const m = /^\/projects\/([^/]+)\/?$/.exec(path);
  if (!m || m[1] === undefined) return { name: 'not-found' };
  try {
    const id = decodeURIComponent(m[1]);
    return id === '' ? { name: 'not-found' } : { name: 'project', id };
  } catch {
    return { name: 'not-found' };
  }
}

export function projectHref(id: string): string {
  return '#/projects/' + encodeURIComponent(id);
}

export function startRouter(render: (route: Route) => void): void {
  const run = () => render(parseHash(window.location.hash));
  window.addEventListener('hashchange', run);
  run();
}
