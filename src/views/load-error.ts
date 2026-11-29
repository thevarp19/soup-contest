import { h } from '../dom';
import type { View } from './types';

export function loadErrorView(): View {
  return {
    title: 'Content unavailable',
    node: h('section', { class: 'container state' },
      h('h1', { tabIndex: -1 }, 'Content unavailable'),
      h('p', { class: 'lead' }, 'The content could not be loaded. Check your connection and try again.'),
      h('button', { type: 'button', class: 'btn btn--primary', on: { click: () => window.location.reload() } }, 'Try again'),
    ),
  };
}
