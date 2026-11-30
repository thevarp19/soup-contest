import type { Project, Site } from './data/types';
import { clear } from './dom';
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

function viewFor(site: Site, route: Route, b: Builders): View {
  if (route.name === 'home') return b.home(site);
  if (route.name === 'project') {
    for (const id of route.ids) {
      const project = site.byId.get(id);
      if (project) return b.project(site, project);
    }
  }
  return notFoundView(site);
}

export function show(root: HTMLElement, view: View, moveFocus: boolean): void {
  clear(root);
  root.appendChild(view.node);
  document.title = view.title;
  window.scrollTo(0, 0);
  if (moveFocus) view.node.querySelector('h1')?.focus();
}

/** Returns a render function that never throws; failures show the load-error view. */
export function createRenderer(root: HTMLElement, site: Site, builders: Builders = defaults): (route: Route) => void {
  let first = true;
  return (route) => {
    const moveFocus = !first;
    first = false;
    try {
      show(root, viewFor(site, route, builders), moveFocus);
    } catch {
      try {
        show(root, loadErrorView(), moveFocus);
      } catch {
        /* nothing more can be done; never rethrow */
      }
    }
  };
}
