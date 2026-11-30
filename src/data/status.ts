import type { Status, StatusKind } from './types';
import { has, str } from './text';

export const STATUS_ORDER: StatusKind[] = ['released', 'beta', 'in_development', 'archived', 'other'];

/**
 * The words for each status the format lists, in one place: on a badge, over the group of its
 * projects on the home page, and after a count ("3 available now").
 * Any other status has no words of ours: it is shown as the data gives it.
 */
const WORDS = {
  released: { label: 'Available now', heading: 'Available now', counted: 'available now' },
  beta: { label: 'Beta', heading: 'In beta — try it early', counted: 'in beta' },
  in_development: { label: 'In development', heading: 'In development — not ready yet', counted: 'in development' },
  archived: { label: 'Archived', heading: 'Archived — no longer maintained', counted: 'archived' },
} satisfies Record<Exclude<StatusKind, 'other'>, { label: string; heading: string; counted: string }>;

export function toStatus(raw: unknown, note: unknown): Status {
  const s = str(raw);
  const n = str(note);
  let status: Status;
  if (s !== undefined && has(WORDS, s)) {
    status = { kind: s, key: s, label: WORDS[s].label, raw: s };
  } else if (s !== undefined) {
    status = { kind: 'other', key: s, label: s, raw: s };
  } else {
    status = { kind: 'other', key: 'Status unknown', label: 'Status unknown' };
  }
  if (n !== undefined) status.note = n;
  return status;
}

/** What the group of projects with this status is called: its heading, and its words after a count. */
export function groupWords(status: Status): { heading: string; counted: string } {
  return status.kind === 'other' ? { heading: status.label, counted: status.label } : WORDS[status.kind];
}
