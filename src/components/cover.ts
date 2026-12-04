import type { Project } from '../data/types';
import { h } from '../dom';

/*
 * The cover of a project: a small abstract picture drawn from its id, so every project has one of its own
 * whether or not the data gives it an image, and the same one on every visit. A pattern (stripes, arcs,
 * dots, discs, waves or tiles) in one of the palettes of components/cover.css, its details varied by a
 * random sequence seeded with the id. Decoration only: hidden from screen readers, as the name is always
 * written next to it. Nothing of the data is drawn, only numbers derived from the id.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

/** The drawing's size for each shape of box: drawn to the box's proportions, so little is cut off. */
const SIZES = { thumb: [160, 90], banner: [360, 90], poster: [440, 90] } as const;

/** How many palettes components/cover.css defines (data-palette 0 … PALETTES - 1). */
const PALETTES = 8;

type Draw = (svg: SVGElement, random: () => number, W: number, H: number) => void;

/** A stable 32-bit number from a string (FNV-1a). */
function hash(text: string): number {
  let n = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    n ^= text.charCodeAt(i);
    n = Math.imul(n, 0x01000193) >>> 0;
  }
  return n;
}

/** A small seeded random sequence (mulberry32): the same seed always draws the same cover. */
function sequence(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (n: number): string => String(Math.round(n * 10) / 10);

/** A shape in one of the three inks of the palette: 'fg', 'mid' or 'bg' (see cover.css). */
function shape(svg: SVGElement, tag: string, ink: 'fg' | 'mid' | 'bg', attrs: Record<string, number | string>): void {
  const el = document.createElementNS(SVG_NS, tag);
  el.setAttribute('class', `cover__${ink}`);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, typeof v === 'number' ? round(v) : v);
  svg.appendChild(el);
}

const pick = <T>(random: () => number, items: readonly T[]): T => items[Math.floor(random() * items.length)]!;

/** Broad diagonal bands, two inks over the ground. */
const stripes: Draw = (svg, random, W, H) => {
  const width = 8 + random() * 10;
  const angle = pick(random, [-35, -20, 25, 40]);
  const g = document.createElementNS(SVG_NS, 'g');
  g.setAttribute('transform', `rotate(${angle} ${W / 2} ${H / 2})`);
  svg.appendChild(g);
  for (let x = -W, i = 0; x < W * 2; x += width * 2, i += 1) {
    shape(g, 'rect', i % 3 === 0 ? 'mid' : 'fg', { x, y: -H, width, height: H * 3 });
  }
};

/** Rings spreading from one corner. */
const arcs: Draw = (svg, random, W, H) => {
  const cx = random() < 0.5 ? 0 : W;
  const cy = random() < 0.5 ? 0 : H;
  const step = 9 + random() * 7;
  for (let r = Math.hypot(W, H), i = 0; r > 4; r -= step, i += 1) {
    shape(svg, 'circle', i % 2 === 0 ? 'fg' : (i % 4 === 1 ? 'bg' : 'mid'), { cx, cy, r });
  }
};

/** A halftone: a grid of dots that grow toward one side. */
const dots: Draw = (svg, random, W, H) => {
  const gap = 12 + random() * 5;
  const fromLeft = random() < 0.5;
  for (let x = gap / 2; x < W; x += gap) {
    for (let y = gap / 2; y < H; y += gap) {
      const t = fromLeft ? 1 - x / W : x / W;
      shape(svg, 'circle', 'fg', { cx: x, cy: y, r: 0.8 + t * gap * 0.42 });
    }
  }
};

/** Two large discs in an eclipse, over a horizon. */
const discs: Draw = (svg, random, W, H) => {
  const r = 30 + random() * 16;
  const cx = W * (0.25 + random() * 0.5);
  const cy = H * (0.36 + random() * 0.28);
  shape(svg, 'rect', 'mid', { x: 0, y: cy + r * 0.35, width: W, height: H });
  shape(svg, 'circle', 'fg', { cx, cy, r });
  shape(svg, 'circle', 'bg', { cx: cx + r * (random() < 0.5 ? 0.55 : -0.55), cy: cy - r * 0.2, r: r * 0.72 });
};

/** Bands of waves, one under another. */
const waves: Draw = (svg, random, W, H) => {
  const amplitude = 4 + random() * 6;
  const length = 30 + random() * 30;
  const band = 12 + random() * 6;
  for (let y = -band, i = 0; y < H + band; y += band, i += 1) {
    let d = `M0 ${round(y)}`;
    for (let x = 0; x <= W + length; x += length / 2) {
      const up = (x / (length / 2)) % 2 === 0 ? -amplitude : amplitude;
      d += ` Q${round(x + length / 4)} ${round(y + up)} ${round(x + length / 2)} ${round(y)}`;
    }
    d += ` V${H + band} H0 Z`;
    shape(svg, 'path', i % 2 === 0 ? 'fg' : 'mid', { d });
  }
};

/** A grid of square tiles, each with a quarter circle turned to one of its corners. */
const tiles: Draw = (svg, random, W, H) => {
  const size = pick(random, [20, 25, 32]);
  for (let x = 0; x < W; x += size) {
    for (let y = 0; y < H; y += size) {
      const cx = x + (random() < 0.5 ? 0 : size);
      const cy = y + (random() < 0.5 ? 0 : size);
      const ink = random() < 0.25 ? 'mid' : 'fg';
      const ex = cx === x ? size : -size;
      const d = `M${cx} ${cy} L${cx + ex} ${cy} A${size} ${size} 0 0 ${(cx === x) === (cy === y) ? 1 : 0} ${cx} ${cy + (cy === y ? size : -size)} Z`;
      shape(svg, 'path', ink, { d });
    }
  }
};

const PATTERNS: readonly Draw[] = [stripes, arcs, dots, discs, waves, tiles];

/**
 * The cover of a project. 'thumb' is a small square, 'banner' a wide strip across a card,
 * 'poster' the large picture on the project's page. The picture fills its box whatever its shape.
 */
export function cover(project: Project, kind: 'thumb' | 'banner' | 'poster'): HTMLElement {
  const [W, H] = SIZES[kind];
  const random = sequence(hash(project.key));
  const palette = Math.floor(random() * PALETTES);
  const draw = PATTERNS[Math.floor(random() * PATTERNS.length)]!;

  const svg = document.createElementNS(SVG_NS, 'svg');
  for (const [k, v] of Object.entries({
    class: 'cover__art', viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'xMidYMid slice', focusable: 'false',
  })) svg.setAttribute(k, v);
  shape(svg, 'rect', 'bg', { x: 0, y: 0, width: W, height: H });
  draw(svg, random, W, H);

  return h('span', {
    class: `cover cover--${kind}`, aria: { hidden: 'true' }, dataset: { palette: String(palette) },
  }, svg);
}
