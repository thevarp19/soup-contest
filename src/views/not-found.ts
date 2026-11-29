import { h } from '../dom';
import type { Site } from '../data/types';
import type { View } from './types';

export function notFoundView(site: Site): View {
  return {
    title: `Page not found — ${site.company.name}`,
    node: h('section', null,
      h('h1', { tabIndex: -1 }, 'Page not found'),
      h('p', null, 'The page you are looking for does not exist or has moved.'),
      h('a', { href: '#/' }, 'Back to all projects'),
    ),
  };
}
