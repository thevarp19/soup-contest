import { h } from '../dom';
import type { Site } from '../data/types';
import type { View } from './types';

export function notFoundView(site: Site): View {
  return {
    title: `Page not found — ${site.company.name}`,
    node: h('section', { class: 'container state' },
      h('h1', { tabIndex: -1 }, 'Page not found'),
      h('p', { class: 'lead' }, 'The page you are looking for does not exist or has moved.'),
      h('a', { class: 'btn btn--primary', href: '#/' }, 'Back to all projects'),
    ),
  };
}
