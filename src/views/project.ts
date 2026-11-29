import { h, text } from '../dom';
import type { Project, Site } from '../data/types';
import type { View } from './types';

// Temporary minimal view; replaced in a later task.
export function projectView(site: Site, project: Project): View {
  return {
    title: `${project.name} — ${site.company.name}`,
    node: h('section', { class: 'container state' },
      h('h1', { tabIndex: -1 }, text('span', '', project.name)),
      project.summary ? text('p', '', project.summary) : undefined,
      h('a', { href: '#/' }, 'Back to all projects'),
    ),
  };
}
