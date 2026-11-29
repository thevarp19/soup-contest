import type { Status } from '../data/types';
import { h, text } from '../dom';
import { icon } from './icons';

/** Status as icon + words in a coloured badge, with the free-text note beside it. */
export function statusBadge(status: Status): HTMLElement {
  const badge = h('span', { class: 'badge', dataset: { status: status.kind } },
    icon(`status-${status.kind}`),
    text('span', 'badge__label', status.label),
  );
  return h('span', { class: 'status' },
    badge,
    status.note !== undefined && text('span', 'status__note', status.note),
  );
}
