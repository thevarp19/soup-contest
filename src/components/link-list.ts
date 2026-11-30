import type { SafeLink } from '../data/types';
import { h, text } from '../dom';
import { linkIcon } from './icons';

interface LinkListOptions {
  /** Also show what kind of link each one is and its written-out address. */
  showAddress?: boolean;
}

/**
 * Icon + label. It is an <a> only when the model holds a safe href; otherwise it is plain
 * text followed by the raw address, so the reader still sees where it would have led.
 */
function linkItem(link: SafeLink, showAddress: boolean): HTMLElement {
  const { href, address } = link;
  const addressShown = (showAddress || href === undefined) && address !== undefined && address !== link.label;
  const words = h('span', { class: 'link-icon__text' },
    text('span', { class: 'link-icon__label' }, link.label),
    showAddress && [' ', text('span', { class: 'link-icon__kind' }, link.kindLabel)],
    addressShown && [' ', text('span', { class: 'link-icon__address' }, address)],
  );
  return href !== undefined
    ? h('a', { class: 'link-icon', href, attrs: { rel: 'noopener noreferrer' } }, linkIcon(link.kind), words)
    : h('span', { class: 'link-icon' }, linkIcon(link.kind), words);
}

/** A list of links from the data; nothing at all when there are none. */
export function linkList(links: SafeLink[], opts: LinkListOptions = {}): HTMLElement | undefined {
  if (links.length === 0) return undefined;
  const showAddress = opts.showAddress === true;
  return h('ul', { class: showAddress ? 'link-list link-list--detailed' : 'link-list' },
    links.map((link) => h('li', null, linkItem(link, showAddress))));
}
