import type { ProjectImage, SafeLink } from './types';
import { has, str } from './text';

/** The eight kinds of link the format lists, in interface words. */
const KIND_LABELS = {
  site: 'Website', docs: 'Docs', github: 'GitHub', download: 'Download',
  paper: 'Paper', video: 'Video', community: 'Community', social: 'Social',
};

/** The trimmed url when it parses and is http:, https: or mailto:; otherwise undefined. */
export function safeHref(url: unknown): string | undefined {
  if (typeof url !== 'string') return undefined;
  const s = url.trim();
  try {
    const { protocol } = new URL(s);
    return protocol === 'http:' || protocol === 'https:' || protocol === 'mailto:' ? s : undefined;
  } catch {
    return undefined;
  }
}

export function toLink(raw: unknown): SafeLink | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const kind = str(r.kind) ?? '';
  const listed = kind.toLowerCase();
  // A listed kind is named in interface words; any other is shown as given; without a kind it is a plain link.
  const kindLabel = has(KIND_LABELS, listed) ? KIND_LABELS[listed] : kind || 'Link';
  const address = str(r.url);
  const label = str(r.label) ?? (address === undefined ? undefined : kindLabel);
  if (label === undefined) return undefined;
  // href/address are always present as keys (possibly undefined) so consumers can destructure them.
  return { kind, kindLabel, label, href: safeHref(address), address };
}

export function resolveImage(raw: unknown, baseUrl: string): ProjectImage | undefined {
  const s = typeof raw === 'string' ? str(raw) : undefined;
  if (s === undefined) return undefined;
  try {
    const u = new URL(s, baseUrl);
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return u.origin === new URL(baseUrl).origin
        ? { kind: 'local', src: u.href, raw: s }
        : { kind: 'external', href: u.href, raw: s };
    }
  } catch { /* fall through to text */ }
  return { kind: 'text', text: s };
}
