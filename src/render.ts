import type { Project, Site } from './data/types';
import { clear } from './dom';
import { keepPlace, returnToPlace } from './reveal';
import type { Route } from './router';
import { homeView } from './views/home';
import { loadErrorView } from './views/load-error';
import { notFoundView } from './views/not-found';
import { projectView } from './views/project';
import type { View } from './views/types';

export interface Builders {
  home(site: Site): View;
  project(site: Site, project: Project): View;
}

const defaults: Builders = { home: homeView, project: projectView };

/** The project a route names: the first of the ids its address may mean that is the id of a project. */
function projectFor(site: Site, route: Route): Project | undefined {
  if (route.name !== 'project') return undefined;
  for (const id of route.ids) {
    const project = site.byId.get(id);
    if (project) return project;
  }
  return undefined;
}

/**
 * Puts a view on screen. It starts at the top, with focus on its heading when `moveFocus` is set;
 * with `back`, the home page is instead given back as the reader left it, if they did leave it.
 */
export function show(root: HTMLElement, view: View, moveFocus: boolean, back = false): void {
  clear(root);
  root.appendChild(view.node);
  document.title = view.title;
  if (back && returnToPlace(view.node)) return;
  window.scrollTo(0, 0);
  if (moveFocus) view.node.querySelector('h1')?.focus();
}

/** Returns a render function that never throws; failures show the load-error view. */
export function createRenderer(root: HTMLElement, site: Site, builders: Builders = defaults): (route: Route) => void {
  let first = true;
  let onHome = false;
  return (route) => {
    const moveFocus = !first;
    first = false;
    const toHome = route.name === 'home';
    try {
      const project = projectFor(site, route);
      // The hash has changed but the page has not: this is the last moment the home page can be measured.
      if (onHome && !toHome) keepPlace(project?.key);
      const view = toHome ? builders.home(site) : project ? builders.project(site, project) : notFoundView(site);
      show(root, view, moveFocus, toHome && !onHome && moveFocus);
      onHome = toHome;
    } catch {
      onHome = false;
      try {
        show(root, loadErrorView(), moveFocus);
      } catch {
        /* nothing more can be done; never rethrow */
      }
    }
  };
}
