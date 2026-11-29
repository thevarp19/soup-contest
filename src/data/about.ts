import type { Company } from './types';

/** Whether there is anything to put in an About section. The header control and the home view both ask this. */
export function hasAbout(company: Company): boolean {
  return company.about.length > 0 || company.email !== undefined || company.links.length > 0;
}
