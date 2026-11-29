import type { Company, SafeLink } from './types';

/** Whether there is anything to put in an About section. The header control and the home view both ask this. */
export function hasAbout(company: Company): boolean {
  return company.about.length > 0 || company.email !== undefined || company.links.length > 0;
}

/** The ways to reach the company, as one list: the contact address first, then the company links. */
export function contactLinks(company: Company): SafeLink[] {
  const { email, links } = company;
  if (!email) return links;
  return [{ kind: 'mail', kindLabel: 'Email', label: email.text, href: email.href, address: undefined }, ...links];
}
