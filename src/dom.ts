export type Child = Node | string | undefined | false;

interface Props {
  class?: string;
  id?: string;
  href?: string;
  dir?: string;
  type?: string;
  role?: string;
  tabIndex?: number;
  dataset?: Record<string, string>;
  aria?: Record<string, string>;
  attrs?: Record<string, string>;
  on?: { [E in keyof HTMLElementEventMap]?: (event: HTMLElementEventMap[E]) => void };
}

function append(parent: Node, child: Child | Child[]): void {
  if (Array.isArray(child)) {
    for (const c of child) append(parent, c);
  } else if (typeof child === 'string') {
    parent.appendChild(document.createTextNode(child));
  } else if (child) {
    parent.appendChild(child);
  }
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Props | null,
  ...children: (Child | Child[])[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props) {
    if (props.class !== undefined) el.className = props.class;
    if (props.id !== undefined) el.id = props.id;
    if (props.href !== undefined) el.setAttribute('href', props.href);
    if (props.dir !== undefined) el.setAttribute('dir', props.dir);
    if (props.type !== undefined) el.setAttribute('type', props.type);
    if (props.role !== undefined) el.setAttribute('role', props.role);
    if (props.tabIndex !== undefined) el.tabIndex = props.tabIndex;
    for (const [k, v] of Object.entries(props.dataset ?? {})) el.dataset[k] = v;
    for (const [k, v] of Object.entries(props.aria ?? {})) el.setAttribute(`aria-${k}`, v);
    for (const [k, v] of Object.entries(props.attrs ?? {})) el.setAttribute(k, v);
    for (const [k, fn] of Object.entries(props.on ?? {})) {
      el.addEventListener(k, fn as EventListener);
    }
  }
  for (const c of children) append(el, c);
  return el;
}

/**
 * An element whose content is one string of the data. Every such string enters the page here:
 * as a text node, never as markup, with its direction left to the browser (the text may be right-to-left).
 */
export function text<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props | null, value: string): HTMLElementTagNameMap[K] {
  const el = h(tag, { ...props, dir: 'auto' });
  el.textContent = value;
  return el;
}

export function clear(node: Element): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}
