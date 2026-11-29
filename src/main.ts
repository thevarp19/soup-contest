import { loadSite } from './data/load';
import type { Site } from './data/types';
import { clear } from './dom';
import { startRouter, type Route } from './router';
import { homeView } from './views/home';
import { loadErrorView } from './views/load-error';
import { notFoundView } from './views/not-found';
import { projectView } from './views/project';
import type { View } from './views/types';

function viewFor(site: Site, route: Route): View {
  if (route.name === 'home') return homeView(site);
  if (route.name === 'project') {
    const project = site.byId.get(route.id);
    if (project) return projectView(site, project);
  }
  return notFoundView(site);
}

function show(root: HTMLElement, view: View, moveFocus: boolean): void {
  clear(root);
  root.appendChild(view.node);
  document.title = view.title;
  window.scrollTo(0, 0);
  if (moveFocus) view.node.querySelector('h1')?.focus();
}

async function main(): Promise<void> {
  const root = document.getElementById('app');
  if (!root) return;
  let site: Site;
  try {
    site = await loadSite();
  } catch {
    show(root, loadErrorView(), false);
    return;
  }
  let first = true;
  startRouter((route) => {
    show(root, viewFor(site, route), !first);
    first = false;
  });
}

main().catch(() => {});
