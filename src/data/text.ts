/** Trimmed string; numbers and booleans are stringified; everything else is absent. */
export function str(v: unknown): string | undefined {
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t === '' ? undefined : t;
}

/** True when `key` is a key of the object itself: "constructor" and other inherited names are not. */
export function has<T extends object>(o: T, key: PropertyKey): key is keyof T {
  return Object.prototype.hasOwnProperty.call(o, key);
}

export function list(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

export function paragraphs(v: unknown): string[] {
  const s = str(v);
  if (s === undefined) return [];
  return s.split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p !== '');
}
