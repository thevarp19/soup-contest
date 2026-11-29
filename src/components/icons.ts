import type { StatusKind } from '../data/types';

/** A stroked path, or a path with a style: 'fill' (solid, even-odd) or 'dash' (dashed stroke). */
type Shape = string | [d: string, style: 'fill' | 'dash'];

const RING = 'M12 3.75a8.25 8.25 0 1 0 0 16.5a8.25 8.25 0 0 0 0-16.5z';

/*
 * 24 × 24 grid, 1.75 stroke, round joins. Static strings only — never data.
 * The status icons read as a scale of readiness: a dashed outline (being built),
 * a half-filled disc (beta), a full disc with a check (available), a storage box (archived).
 */
const ICONS = {
  // link kinds
  site: [RING, 'M12 3.75c2.4 2.4 3.6 5.1 3.6 8.25s-1.2 5.85-3.6 8.25c-2.4-2.4-3.6-5.1-3.6-8.25S9.6 6.15 12 3.75z', 'M3.75 12h16.5'],
  docs: ['M12 6.6C10.4 5.4 8.2 4.8 5 4.8a1 1 0 0 0-1 1v10.6a1 1 0 0 0 1 1c3.2 0 5.4.6 7 1.8c1.6-1.2 3.8-1.8 7-1.8a1 1 0 0 0 1-1V5.8a1 1 0 0 0-1-1c-3.2 0-5.4.6-7 1.8z', 'M12 6.6v12.6'],
  github: ['M8.5 7.5L4 12l4.5 4.5', 'M15.5 7.5L20 12l-4.5 4.5', 'M13.5 5l-3 14'],
  download: ['M12 4v11', 'M7.5 10.5L12 15l4.5-4.5', 'M5 19.5h14'],
  paper: ['M7.5 3.5H14l4.5 4.5v11.5a1 1 0 0 1-1 1h-10a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z', 'M14 3.5V8h4.5', 'M9.5 12.5h5', 'M9.5 16h5'],
  video: ['M4.5 5.5h15a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1z', 'M10.25 9.25v5.5L15 12z'],
  community: ['M9 5.5a3 3 0 1 0 0 6a3 3 0 0 0 0-6z', 'M3.5 19c.4-3.2 2.5-5 5.5-5s5.1 1.8 5.5 5', 'M15.5 5.7a3 3 0 0 1 0 5.6', 'M17 14.3c2 .6 3.2 2.2 3.5 4.7'],
  social: ['M6 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5z', 'M17.5 3.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5z', 'M17.5 15.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5z', 'M8.2 10.8l7.1-3.7', 'M8.2 13.2l7.1 3.7'],
  link: ['M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1', 'M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1'],
  mail: ['M4 5.5h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1z', 'M3.5 7l8.5 6l8.5-6'],
  external: ['M8 16l8-8', 'M9.5 8H16v6.5'],
  // statuses
  'status-released': [['M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM7.13 12.97l3.59 3.6l6.27-6.72l-1.38-1.3l-4.93 5.28l-2.21-2.2z', 'fill']],
  'status-beta': [RING, ['M12 3.75a8.25 8.25 0 0 0 0 16.5z', 'fill']],
  'status-in_development': [[RING, 'dash']],
  'status-archived': ['M4.5 5h15a1 1 0 0 1 1 1v2.5a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z', 'M5.5 9.5V18a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V9.5', 'M10 13.5h4'],
  'status-other': [RING, ['M12 10.25a1.75 1.75 0 1 0 0 3.5a1.75 1.75 0 0 0 0-3.5z', 'fill']],
  // interface
  'arrow-right': ['M5 12h14', 'M13.5 6.5L19 12l-5.5 5.5'],
  'arrow-left': ['M19 12H5', 'M10.5 6.5L5 12l5.5 5.5'],
  'arrow-down': ['M12 5v14', 'M6.5 13.5L12 19l5.5-5.5'],
  copy: ['M9.5 8.5h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z', 'M15.5 8.5v-3a1 1 0 0 0-1-1h-9a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h3'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  search: ['M10.5 4.5a6 6 0 1 0 0 12a6 6 0 0 0 0-12z', 'M15 15l4.5 4.5'],
  star: ['M12 3.5l2.6 5.4l5.9.8l-4.3 4.1l1.1 5.9l-5.3-2.8l-5.3 2.8l1.1-5.9l-4.3-4.1l5.9-.8z'],
  sun: ['M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8z', 'M12 2.5v2', 'M12 19.5v2', 'M2.5 12h2', 'M19.5 12h2', 'M5.3 5.3l1.4 1.4', 'M17.3 17.3l1.4 1.4', 'M5.3 18.7l1.4-1.4', 'M17.3 6.7l1.4-1.4'],
  moon: ['M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z'],
} satisfies Record<string, Shape[]> & Record<`status-${StatusKind}`, Shape[]>;

export type IconName = keyof typeof ICONS;

const SVG_NS = 'http://www.w3.org/2000/svg';

/** A decorative inline icon in the current text colour. Always pair it with a text label. */
export function icon(name: IconName): SVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  const attrs: Record<string, string> = {
    class: 'icon', viewBox: '0 0 24 24', width: '20', height: '20', 'aria-hidden': 'true', focusable: 'false',
    fill: 'none', stroke: 'currentColor', 'stroke-width': '1.75', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
  };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  const shapes: Shape[] = ICONS[name];
  for (const shape of shapes) {
    const [d, style] = typeof shape === 'string' ? [shape] : shape;
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    if (style === 'fill') {
      path.setAttribute('fill', 'currentColor');
      path.setAttribute('fill-rule', 'evenodd');
      path.setAttribute('stroke', 'none');
    } else if (style === 'dash') {
      path.setAttribute('stroke-dasharray', '3.2 3.28');
    }
    svg.appendChild(path);
  }
  return svg;
}

const LINK_KINDS: ReadonlySet<string> = new Set(
  ['site', 'docs', 'github', 'download', 'paper', 'video', 'community', 'social', 'mail'] satisfies IconName[],
);

/** The icon for a link kind from the data (or `mail`, the contact address); a generic link icon for any other kind. */
export function linkIcon(kind: string): SVGElement {
  const k = kind.toLowerCase();
  return icon(LINK_KINDS.has(k) ? (k as IconName) : 'link');
}
