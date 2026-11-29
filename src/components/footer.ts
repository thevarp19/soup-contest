import type { Company, SafeLink } from '../data/types';
import { h, text } from '../dom';
import { icon, linkIcon } from './icons';

/** Icon + label: a link when there is a safe href, otherwise plain text followed by the raw address. */
function footerLink(link: SafeLink): HTMLElement {
  const label = text('span', 'link-icon__label', link.label);
  if (link.href !== undefined) {
    return h('a', { class: 'link-icon', href: link.href, attrs: { rel: 'noopener noreferrer' } }, linkIcon(link.kind), label);
  }
  const { address } = link;
  const tail = address !== undefined && address !== link.label ? [' ', text('span', 'link-icon__address', address)] : [];
  return h('span', { class: 'link-icon' }, linkIcon(link.kind), h('span', null, label, tail));
}

function footerEmail(email: NonNullable<Company['email']>): HTMLElement {
  const label = text('span', 'link-icon__label', email.text);
  return email.href !== undefined
    ? h('a', { class: 'link-icon', href: email.href }, icon('mail'), label)
    : h('span', { class: 'link-icon' }, icon('mail'), label);
}

/** Company name, contact email and company links. Parts without data are not created. */
export function siteFooter(company: Company): HTMLElement {
  const items = [
    company.email && footerEmail(company.email),
    ...company.links.map(footerLink),
  ].filter((item): item is HTMLElement => Boolean(item));

  return h('footer', { class: 'site-footer' },
    h('div', { class: 'container site-footer__inner' },
      text('p', 'site-footer__name', company.name),
      items.length > 0 && h('ul', { class: 'site-footer__links' }, items.map((item) => h('li', null, item))),
    ),
  );
}
