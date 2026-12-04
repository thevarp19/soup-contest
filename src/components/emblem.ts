import type { Project } from '../data/types';
import { h } from '../dom';

/** The first character a reader sees of a name: a whole grapheme, so an emoji or a letter with marks stays whole. */
function firstGrapheme(name: string): string {
  const trimmed = name.trim();
  // Intl.Segmenter is in every current browser but not in the ES2020 library the build targets.
  const { Segmenter } = Intl as unknown as {
    Segmenter?: new (locale: undefined, options: { granularity: 'grapheme' }) => { segment(text: string): Iterable<{ segment: string }> };
  };
  try {
    if (Segmenter) for (const { segment } of new Segmenter(undefined, { granularity: 'grapheme' }).segment(trimmed)) return segment;
  } catch {
    /* no Intl.Segmenter: the first code point */
  }
  return Array.from(trimmed)[0] ?? '';
}

/** A small, stable number from a string, so a project keeps its mark from visit to visit. */
function hash(text: string): number {
  let n = 0;
  for (let i = 0; i < text.length; i += 1) n = (n * 31 + text.charCodeAt(i)) >>> 0;
  return n;
}

/** How many corner shapes the style sheet draws (components/emblem.css). */
const SHAPES = 4;

/**
 * The mark of a project: the first character of its name on a tile of the brand colour, the tile's corners
 * chosen by its id. It tells projects apart at a glance where the data has no picture for them.
 * Decoration only: hidden from screen readers, as the name is always written next to it.
 * Returns undefined for a name with nothing to draw.
 */
export function emblem(project: Project, size: 's' | 'm' | 'l' = 'm'): HTMLElement | undefined {
  const glyph = firstGrapheme(project.name);
  if (glyph.trim() === '') return undefined;
  return h('span', {
    class: `emblem emblem--${size}`,
    dir: 'auto',
    aria: { hidden: 'true' },
    dataset: { shape: String(hash(project.key) % SHAPES) },
  }, glyph.toLocaleUpperCase());
}
