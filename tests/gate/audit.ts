/*
 * Checks that run inside the page. Playwright sends each function to the browser as source text,
 * so every one of them is self-contained: no imports, no helpers from this module.
 */

export interface AuditOptions {
  /** A string from a data field outside the brief's table; it must never be shown. */
  ignoredMarker: string;
}

/**
 * Looks at the rendered page for everything the gate and the robustness checks reject,
 * and returns one line per finding ("check: detail"). An empty list means a clean page.
 */
export function auditPage({ ignoredMarker }: AuditOptions): string[] {
  const TOLERANCE = 0.5;
  const findings: string[] = [];
  const counts = new Map<string, number>();
  /** At most a handful of findings per check: one broken rule tends to repeat on every card. */
  const report = (check: string, detail: string): void => {
    const n = (counts.get(check) ?? 0) + 1;
    counts.set(check, n);
    if (n <= 6) findings.push(`${check}: ${detail}`);
    else if (n === 7) findings.push(`${check}: … and more`);
  };

  const styles = new WeakMap<Element, CSSStyleDeclaration>();
  const style = (el: Element): CSSStyleDeclaration => {
    let s = styles.get(el);
    if (!s) {
      s = getComputedStyle(el);
      styles.set(el, s);
    }
    return s;
  };
  const name = (el: Element): string => {
    const cls = typeof el.className === 'string' && el.className !== '' ? '.' + el.className.trim().split(/\s+/).join('.') : '';
    const words = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
    return `<${el.tagName.toLowerCase()}${cls}>${words === '' ? '' : ` "${words.slice(0, 50)}${words.length > 50 ? '…' : ''}"`}`;
  };
  const alpha = (color: string): number => {
    if (color === 'transparent') return 0;
    const m = /^rgba?\(([^)]+)\)$/.exec(color);
    if (!m) return 1;
    const parts = m[1]!.split(/[,/]\s*|\s+/).filter((p) => p !== '');
    return parts.length > 3 ? parseFloat(parts[3]!) : 1;
  };

  /*
   * The two utilities that hide text on purpose, both in base.css: `.visually-hidden` (text for screen
   * readers) and the skip link until it has focus. They are a 1px clipped box and are left out by name.
   */
  const hiddenOnPurpose = (el: Element): boolean =>
    el.closest('.visually-hidden') !== null || el.closest('.skip-link:not(:focus)') !== null;
  const shown = (el: Element): boolean =>
    el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !hiddenOnPurpose(el);
  const MEDIA = 'img, svg, canvas, video, picture, input, select, textarea, hr, progress, meter';
  const loaded = (el: Element): boolean => !(el instanceof HTMLImageElement) || (el.complete && el.naturalWidth > 0);
  const hasMedia = (el: Element): boolean =>
    (el.matches(MEDIA) && loaded(el)) || [...el.querySelectorAll(MEDIA)].some((m) => shown(m) && loaded(m));
  const textOf = (el: Element): string => (el instanceof HTMLElement ? el.innerText : el.textContent ?? '').trim();

  const all = [...document.body.querySelectorAll('*')].filter((el) => el.closest('svg') === null || el.tagName === 'svg');
  const visible = all.filter(shown);

  // ---- No horizontal page scroll --------------------------------------------------------------
  const root = document.documentElement;
  if (root.scrollWidth > window.innerWidth) report('horizontal scroll', `page is ${root.scrollWidth}px wide in a ${window.innerWidth}px window`);
  if (document.body.scrollWidth > window.innerWidth) report('horizontal scroll', `body is ${document.body.scrollWidth}px wide in a ${window.innerWidth}px window`);

  // ---- Boxes ------------------------------------------------------------------------------------
  type Box = { left: number; top: number; right: number; bottom: number };
  const clips = (el: Element): boolean => style(el).overflowX !== 'visible' || style(el).overflowY !== 'visible';
  /** The boxes of an element (one per line for inline text), cut to what its scrolling or clipping ancestors show. */
  const boxes = (el: Element): Box[] => {
    const out: Box[] = [];
    for (const r of el.getClientRects()) {
      let box: Box | undefined = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      for (let a = el.parentElement; a && a !== document.body && box; a = a.parentElement) {
        if (!clips(a)) continue;
        const c = a.getBoundingClientRect();
        box = { left: Math.max(box.left, c.left), top: Math.max(box.top, c.top), right: Math.min(box.right, c.right), bottom: Math.min(box.bottom, c.bottom) };
      }
      if (box && box.right - box.left > TOLERANCE && box.bottom - box.top > TOLERANCE) out.push(box);
    }
    return out;
  };
  const ownText = (el: Element): boolean =>
    [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '');
  const INTERACTIVE = 'a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])';
  /** What a reader sees or presses: elements that carry text of their own, controls, pictures and icons. */
  const pieces = visible
    .filter((el) => ownText(el) || el.matches(INTERACTIVE) || el.matches('img, svg'))
    .map((el) => ({ el, boxes: boxes(el) }))
    .filter((piece) => piece.boxes.length > 0);

  // ---- Nothing sticks out of the window or of the box it belongs to ---------------------------
  for (const { el, boxes: list } of pieces) {
    for (const b of list) {
      if (b.right > window.innerWidth + TOLERANCE || b.left < -TOLERANCE) {
        report('outside the window', `${name(el)} spans ${b.left.toFixed(1)}–${b.right.toFixed(1)}px of ${window.innerWidth}px`);
        break;
      }
    }
    // Up to the nearest box that is placed by coordinates (or clips): inside it, flow layout must contain its content.
    for (let a = el.parentElement, inner: Element = el; a && a !== document.body; inner = a, a = a.parentElement) {
      const position = style(inner).position;
      if (position === 'absolute' || position === 'fixed') break;
      const display = style(a).display;
      if (display === 'inline' || display === 'contents') continue;
      const c = a.getBoundingClientRect();
      const out = list.find((b) => b.left < c.left - 1 || b.right > c.right + 1);
      if (out) {
        report('sticks out of its container', `${name(el)} (${out.left.toFixed(1)}–${out.right.toFixed(1)}px) out of ${name(a)} (${c.left.toFixed(1)}–${c.right.toFixed(1)}px)`);
        break;
      }
      if (clips(a)) break;
    }
  }

  // ---- No text spills out of the box it is set in ---------------------------------------------
  const range = document.createRange();
  for (const el of visible) {
    if (!ownText(el) || el.matches('select, select *')) continue;
    let block: Element = el;
    while (block.parentElement && ['inline', 'contents'].includes(style(block).display)) block = block.parentElement;
    const c = block.getBoundingClientRect();
    // Glyphs may reach a little past a tight line box; a spilled line is a whole line out.
    const slack = parseFloat(style(el).fontSize) * 0.5;
    for (const node of el.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE || (node.textContent ?? '').trim() === '') continue;
      range.selectNodeContents(node);
      const out = [...range.getClientRects()].find((r) => r.width > 0 && r.height > 0
        && (r.left < c.left - 1 || r.right > c.right + 1 || r.top < c.top - slack || r.bottom > c.bottom + slack));
      if (!out) continue;
      // Text that a scrolling box holds back is not a spill: the cut-off check below decides about that box.
      let held = false;
      for (let a: Element | null = block; a && a !== document.body && !held; a = a.parentElement) held = clips(a);
      if (!held) report('text spills out of its box', `${name(el)} reaches ${out.left.toFixed(0)}–${out.right.toFixed(0)}px × ${out.top.toFixed(0)}–${out.bottom.toFixed(0)}px, its box is ${c.left.toFixed(0)}–${c.right.toFixed(0)}px × ${c.top.toFixed(0)}–${c.bottom.toFixed(0)}px`);
    }
  }

  // ---- No overlapping elements ----------------------------------------------------------------
  const flat = pieces.flatMap((piece) => piece.boxes.map((box) => ({ el: piece.el, box })))
    .sort((a, b) => a.box.top - b.box.top);
  const reported = new Set<string>();
  for (let i = 0; i < flat.length; i += 1) {
    const a = flat[i]!;
    for (let j = i + 1; j < flat.length; j += 1) {
      const b = flat[j]!;
      if (b.box.top >= a.box.bottom - TOLERANCE) break;
      if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const w = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
      const h = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
      if (w <= TOLERANCE || h <= TOLERANCE) continue;
      const key = `${pieces.findIndex((p) => p.el === a.el)}/${pieces.findIndex((p) => p.el === b.el)}`;
      if (reported.has(key)) continue;
      reported.add(key);
      report('overlap', `${name(a.el)} and ${name(b.el)} share ${w.toFixed(1)}×${h.toFixed(1)}px`);
    }
  }

  // ---- No text cut off without a way to read it -----------------------------------------------
  for (const el of visible) {
    if ((el.textContent ?? '').trim() === '' || el.tagName === 'svg') continue;
    // A closed native <select> shows one option in a fixed box; the browser opens the full list on demand.
    if (el.matches('select, select *')) continue;
    const s = style(el);
    if (s.textOverflow !== 'clip') report('cut-off text', `${name(el)} has text-overflow: ${s.textOverflow}`);
    const clamp = s.getPropertyValue('-webkit-line-clamp');
    if (clamp !== '' && clamp !== 'none') report('cut-off text', `${name(el)} has -webkit-line-clamp: ${clamp}`);
    if (!(el instanceof HTMLElement)) continue;
    const overflows = el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
    if (!overflows || s.display === 'inline') continue;
    const hides = [s.overflowX, s.overflowY].some((v) => v === 'hidden' || v === 'clip');
    const scrolls = [s.overflowX, s.overflowY].some((v) => v === 'auto' || v === 'scroll');
    if (hides) {
      report('cut-off text', `${name(el)} hides ${el.scrollWidth - el.clientWidth}×${el.scrollHeight - el.clientHeight}px of its content (overflow: ${s.overflowX} ${s.overflowY})`);
    } else if (scrolls) {
      // The one box allowed to scroll inside itself: the install command, which a keyboard user can focus and scroll.
      const installCommand = el.matches('.install > pre') && s.overflowX === 'auto' && el.tabIndex === 0;
      if (!installCommand) report('cut-off text', `${name(el)} scrolls its content inside itself`);
      else if (el.scrollHeight > el.clientHeight + 1) report('cut-off text', `${name(el)} scrolls vertically`);
    }
  }

  // ---- No empty boxes -------------------------------------------------------------------------
  const CONTENT_TAGS = 'p, h1, h2, h3, h4, h5, h6, li, dt, dd, ul, ol, dl, a, button, label, figure, figcaption, section, article, nav, header, footer, main, aside, pre, code, blockquote, table, time';
  for (const el of visible) {
    if (el.tagName === 'svg' || el.matches(MEDIA)) {
      if (el instanceof HTMLImageElement && el.complete && el.naturalWidth === 0) report('empty box', `broken image ${el.getAttribute('src') ?? ''}`);
      continue;
    }
    if (textOf(el) !== '' || hasMedia(el)) continue;
    const r = el.getBoundingClientRect();
    // An element made for content is never left in the page without any, even when it collapses to a line.
    if (el.matches(CONTENT_TAGS)) {
      report('empty box', `${name(el)} is in the page (${r.width.toFixed(0)}×${r.height.toFixed(0)}px) with nothing in it`);
      continue;
    }
    if (r.width < 1 || r.height < 1) continue;
    const s = style(el);
    const bordered = (['Top', 'Right', 'Bottom', 'Left'] as const).some((side) =>
      parseFloat(s[`border${side}Width`]) > 0 && s[`border${side}Style`] !== 'none' && alpha(s[`border${side}Color`]) > 0);
    const painted = alpha(s.backgroundColor) > 0 || s.backgroundImage !== 'none' || s.boxShadow !== 'none';
    if (bordered || painted) report('empty box', `${name(el)} draws a ${r.width.toFixed(0)}×${r.height.toFixed(0)}px box with nothing in it`);
  }
  // A label must have something to label.
  for (const term of document.body.querySelectorAll('dt')) {
    if (!shown(term)) continue;
    const value = term.nextElementSibling;
    if (!value || value.tagName !== 'DD' || !shown(value) || (textOf(value) === '' && !hasMedia(value))) report('empty box', `${name(term)} labels nothing`);
  }
  for (const section of document.body.querySelectorAll('section[aria-labelledby]')) {
    if (!shown(section)) continue;
    const heading = document.getElementById(section.getAttribute('aria-labelledby') ?? '');
    if (!heading || !section.contains(heading) || textOf(heading) === '') {
      report('empty box', `${name(section)} has no heading`);
      continue;
    }
    const head = heading.closest('.section__head') ?? heading;
    const body = [...section.querySelectorAll('*')].some((el) =>
      !head.contains(el) && !el.contains(head) && shown(el) && (textOf(el) !== '' || hasMedia(el)));
    if (!body) report('empty box', `${name(section)} has a heading and nothing under it`);
  }

  // ---- No "null" or "undefined" ---------------------------------------------------------------
  const NOT_A_VALUE = /\bnull\b|\bundefined\b|\[object Object\]/i;
  const NOT_A_NUMBER = /\bNaN\b/;
  const bad = (value: string): boolean => NOT_A_VALUE.test(value) || NOT_A_NUMBER.test(value);
  const pageText = document.body.innerText;
  if (bad(pageText)) {
    const at = pageText.search(NOT_A_VALUE) >= 0 ? pageText.search(NOT_A_VALUE) : pageText.search(NOT_A_NUMBER);
    report('null or undefined', `in the text: "…${pageText.slice(Math.max(0, at - 30), at + 30).replace(/\s+/g, ' ')}…"`);
  }
  if (bad(document.title)) report('null or undefined', `in the title: "${document.title}"`);
  for (const el of all) {
    for (const attribute of ['href', 'src', 'alt', 'title', 'aria-label', 'datetime', 'value', 'placeholder', 'id', 'for']) {
      const value = el.getAttribute(attribute);
      if (value !== null && bad(value)) report('null or undefined', `${name(el)} has ${attribute}="${value.slice(0, 60)}"`);
    }
  }

  // ---- Fields outside the brief's table are ignored -------------------------------------------
  if (pageText.includes(ignoredMarker) || document.title.includes(ignoredMarker)) report('ignored field shown', ignoredMarker);

  // ---- Data stays text ------------------------------------------------------------------------
  if (document.title === 'XSS') report('script ran', 'document.title is "XSS"');
  if ((window as unknown as { __xss?: unknown }).__xss !== undefined) report('script ran', 'window.__xss is set');
  const app = document.getElementById('app');
  for (const el of app ? app.querySelectorAll('*') : []) {
    if (el.matches('script, style, iframe, object, embed, base, meta, link, form, marquee, b, i, textarea, frame, applet')) {
      report('markup from data', `${name(el)} is in the page`);
    }
    for (const attribute of el.attributes) {
      if (/^on/i.test(attribute.name)) report('markup from data', `${name(el)} has ${attribute.name}="${attribute.value.slice(0, 60)}"`);
      if (attribute.name === 'style' && /url\(/i.test(attribute.value)) report('markup from data', `${name(el)} has a style with url()`);
    }
  }
  for (const link of document.querySelectorAll<HTMLAnchorElement | HTMLAreaElement>('a[href], area[href]')) {
    const href = link.getAttribute('href') ?? '';
    // The page's own routes are "#/…" links; everything else must be a web or mail address.
    if (href.startsWith('#')) continue;
    if (!['http:', 'https:', 'mailto:'].includes(link.protocol)) report('unsafe link', `${name(link)} href="${href.slice(0, 80)}"`);
  }
  for (const el of document.querySelectorAll('[src], [srcset], [poster], [data], [action], [formaction]')) {
    for (const attribute of ['src', 'poster', 'data', 'action', 'formaction']) {
      const value = el.getAttribute(attribute);
      if (value === null) continue;
      let origin = '';
      try {
        origin = new URL(value, document.baseURI).origin;
      } catch { /* not an address at all: reported below as foreign */ }
      if (origin !== location.origin) report('foreign address', `${name(el)} ${attribute}="${value.slice(0, 80)}"`);
    }
    if (el.hasAttribute('srcset')) report('foreign address', `${name(el)} has a srcset`);
  }

  return findings;
}

export interface PageTexts {
  title: string;
  /** What a reader can select and copy: `innerText`, so anything `display: none` is not in it. */
  body: string;
  main: string;
  /** Only the text that is really drawn: not transparent, not clipped away, not of zero size. */
  drawnBody: string;
  drawnMain: string;
}

/** The text of the page, twice: as `innerText` gives it and as only the text nodes that are drawn. */
export function readTexts(): PageTexts {
  const drawn = (rootEl: Element | null): string => {
    if (!rootEl) return '';
    const parts: string[] = [];
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || (node.textContent ?? '').trim() === '') continue;
      if (parent.closest('.visually-hidden, .skip-link:not(:focus), script, style') !== null) continue;
      if (!parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const s = getComputedStyle(parent);
      // An invisible ink is "rgba(r, g, b, 0)" or "rgb(r g b / 0)"; plain "rgb(r, g, 0)" is a colour.
      if (parseFloat(s.fontSize) < 1 || /^rgba\(.*,\s*0\)$|\/\s*0\)$/.test(s.color)) continue;
      range.selectNodeContents(node);
      if (![...range.getClientRects()].some((r) => r.width > 0 && r.height > 0)) continue;
      parts.push(node.textContent ?? '');
    }
    return parts.join(' ');
  };
  const main = document.querySelector('main');
  return {
    title: document.title,
    body: document.body.innerText,
    main: main ? main.innerText : '',
    drawnBody: drawn(document.body),
    drawnMain: drawn(main),
  };
}

/**
 * Tags every element whose own text is exactly one of `values` (white space squashed) with
 * `data-gate-click="<n>"` and returns how many it tagged, so the test can click each of them.
 */
export function tagByText(values: string[]): number {
  const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();
  const wanted = new Set(values.map(squash));
  let n = 0;
  for (const el of document.body.querySelectorAll('*')) {
    el.removeAttribute('data-gate-click');
    if (el.children.length > 0 || !wanted.has(squash(el.textContent ?? ''))) continue;
    el.setAttribute('data-gate-click', String(n));
    n += 1;
  }
  return n;
}

export interface FocusStop {
  /** Tag, classes and text of the focused element. */
  what: string;
  /** Whether it, or the box that shows focus for it, draws an outline or a shadow that it does not draw unfocused. */
  indicator: string | null;
  /** Whether it is inside the window and not clipped away. */
  onScreen: boolean;
  matches: { skipLink: boolean; cardLink: boolean; filterControl: boolean; themeSwitch: boolean };
}

/** Describes the element that has keyboard focus right now; null when focus is on the page itself. */
export function describeFocus(): FocusStop | null {
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) return null;
  // Focus is shown on the element or, for a card title, on the card around it.
  let indicator: string | null = null;
  for (let box: Element | null = el, depth = 0; box && depth < 6 && indicator === null; box = box.parentElement, depth += 1) {
    const s = getComputedStyle(box);
    if (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) indicator = `outline ${s.outlineWidth} ${s.outlineStyle} ${s.outlineColor}`;
    else if (box === el && s.boxShadow !== 'none') indicator = `box-shadow ${s.boxShadow}`;
  }
  const r = el.getBoundingClientRect();
  const words = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
  return {
    what: `<${el.tagName.toLowerCase()}${typeof el.className === 'string' && el.className ? '.' + el.className.split(/\s+/).join('.') : ''}> "${words}"`,
    indicator,
    onScreen: r.width > 4 && r.height > 4 && r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth,
    matches: {
      skipLink: el.matches('.skip-link'),
      cardLink: el.matches('.card a[href^="#/projects/"]'),
      filterControl: el.matches('.filters input, .filters select, .filters button'),
      themeSwitch: el.matches('.theme-switch'),
    },
  };
}
