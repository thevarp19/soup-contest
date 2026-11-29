import { h } from '../dom';
import type { View } from './types';

export function loadErrorView(): View {
  return {
    title: 'Content unavailable',
    node: h('section', null,
      h('h1', { tabIndex: -1 }, 'Content unavailable'),
      h('p', null, 'The content could not be loaded. Check your connection and try again.'),
      h('button', { type: 'button', on: { click: () => window.location.reload() } }, 'Try again'),
    ),
  };
}
