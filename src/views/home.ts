import { h, text } from '../dom';
import { projectHref } from '../router';
import type { Site } from '../data/types';
import type { View } from './types';

// Temporary minimal view; replaced in a later task.
export function homeView(site: Site): View {
  return {
    title: site.company.name,
    node: h('section', { class: 'container state' },
      h('h1', { tabIndex: -1 }, text('span', '', site.company.name)),
      h('ul', null, site.projects.map((p) =>
        h('li', null, p.routable ? h('a', { href: projectHref(p.id) }, text('span', '', p.name)) : text('span', '', p.name)))),
    ),
  };
}
