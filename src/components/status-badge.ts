import type { Status } from '../data/types';
import { h, text } from '../dom';
import { icon } from './icons';

/** Status as icon + words in a coloured badge, with the free-text note beside it. */
export function statusBadge(status: Status): HTMLElement {
  const badge = h('span', { class: 'badge', dataset: { status: status.kind } },
    icon(`status-${status.kind}`),
    text('span', { class: 'badge__label' }, status.label),
  );
  return h('span', { class: 'status' },
    badge,
    status.note !== undefined && text('span', { class: 'status__note' }, status.note),
  );
}

/** The mark of a project the company puts forward: the same on its card and on its page. */
export function featuredMarker(): HTMLElement {
  return h('span', { class: 'badge badge--accent' }, icon('star'), 'Featured');
}
