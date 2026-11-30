import type { Highlight } from '../data/types';
import { h, text } from '../dom';

/** All figures are set at one size, as large as the longest of them allows. */
function scale(items: Highlight[]): 'l' | 'm' | 's' {
  const longest = Math.max(0, ...items.map((item) => item.value?.length ?? 0));
  if (longest > 24) return 's';
  return longest > 8 ? 'm' : 'l';
}

/** The project's key figures: each a value with the words that say what it counts. Either may be missing. */
export function highlights(items: Highlight[]): HTMLElement | undefined {
  const shown = items.filter((item) => item.value !== undefined || item.label !== undefined);
  if (shown.length === 0) return undefined;
  return h('ul', { class: 'highlights', dataset: { scale: scale(shown), count: String(shown.length) }, aria: { label: 'Highlights' } },
    shown.map(({ value, label }) => h('li', { class: 'highlights__item' },
      value !== undefined && text('span', { class: 'highlights__value' }, value),
      value !== undefined && label !== undefined && ' ',
      label !== undefined && text('span', { class: 'highlights__label' }, label),
    )));
}
