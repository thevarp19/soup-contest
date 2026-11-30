import type { Feature } from '../data/types';
import { h, text } from '../dom';

/**
 * What the project can do, one item per feature: a title and a sentence, either of which may be missing.
 * Titles are h3, so the list belongs under an h2.
 */
export function features(items: Feature[]): HTMLElement | undefined {
  const shown = items.filter((item) => item.title !== undefined || item.text !== undefined);
  if (shown.length === 0) return undefined;
  return h('ul', { class: 'features' },
    shown.map((item) => h('li', { class: 'features__item' },
      item.title !== undefined && text('h3', { class: 'features__title' }, item.title),
      item.text !== undefined && text('p', { class: 'features__text' }, item.text),
    )));
}
