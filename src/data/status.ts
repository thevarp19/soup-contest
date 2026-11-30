import type { Status, StatusKind } from './types';
import { str } from './text';

const has = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

export const STATUS_ORDER: StatusKind[] = ['released', 'beta', 'in_development', 'archived', 'other'];

const LABELS: Record<string, string> = {
  released: 'Available now', beta: 'Beta', in_development: 'In development', archived: 'Archived',
};
const HEADINGS: Record<string, string> = {
  released: 'Available now',
  beta: 'In beta — try it early',
  in_development: 'In development — not ready yet',
  archived: 'Archived — no longer maintained',
};

export function toStatus(raw: unknown, note: unknown): Status {
  const s = str(raw);
  const n = str(note);
  let status: Status;
  if (s !== undefined && has(LABELS, s)) {
    status = { kind: s as StatusKind, key: s, label: LABELS[s]!, raw: s };
  } else if (s !== undefined) {
    status = { kind: 'other', key: s, label: s, raw: s };
  } else {
    status = { kind: 'other', key: 'Status unknown', label: 'Status unknown' };
  }
  if (n !== undefined) status.note = n;
  return status;
}

export function groupHeading(status: Status): string {
  return status.kind === 'other' ? status.label : HEADINGS[status.kind]!;
}
