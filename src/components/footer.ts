import { contactLinks } from '../data/about';
import type { Company } from '../data/types';
import { h, text } from '../dom';
import { linkList } from './link-list';

/** Company name, contact email and company links. Parts without data are not created. */
export function siteFooter(company: Company): HTMLElement {
  return h('footer', { class: 'site-footer' },
    h('div', { class: 'container site-footer__inner' },
      text('p', { class: 'site-footer__name', attrs: { translate: 'no' } }, company.name),
      linkList(contactLinks(company)),
    ),
  );
}
