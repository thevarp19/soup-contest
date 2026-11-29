import { icon } from '../components/icons';
import { linkList } from '../components/link-list';
import { projectCard } from '../components/project-card';
import { contactLinks, hasAbout } from '../data/about';
import type { Company, Site, StatusGroup, StatusKind } from '../data/types';
import { h, text } from '../dom';
import { reveal } from '../reveal';
import type { View } from './types';

/** How a count of projects reads in the summary: "3 available now". Other statuses use their own words. */
const SUMMARY_WORDS: Partial<Record<StatusKind, string>> = {
  released: 'available now',
  beta: 'in beta',
  in_development: 'in development',
  archived: 'archived',
};

const projectCount = (n: number): string => (n === 1 ? '1 project' : `${n} projects`);

/**
 * The name and tagline are set as large as their length allows:
 * a short statement gets display type, a 200-character one cannot.
 */
function heroScale(company: Company): 'l' | 'm' | 's' {
  const name = company.name.length;
  const tagline = company.tagline?.length ?? 0;
  if (name > 36 || tagline > 140) return 's';
  if (name > 20 || tagline > 90) return 'm';
  return 'l';
}

/** A count of one status; pressing it scrolls to that group of projects. */
function jumpButton(group: StatusGroup, target: HTMLElement): HTMLElement {
  const words = SUMMARY_WORDS[group.kind];
  return h('button', {
    type: 'button', class: 'status-jump', dataset: { status: group.kind },
    on: { click: () => reveal(target) },
  },
    icon(`status-${group.kind}`),
    h('span', null,
      h('strong', null, String(group.projects.length)), ' ',
      words ?? h('span', { dir: 'auto' }, group.label)),
    icon('arrow-down'),
  );
}

/** What the company is, in its own words, and how many of its projects are ready. */
function hero(site: Site, groups: [StatusGroup, HTMLElement][]): HTMLElement {
  const { company } = site;
  const [intro] = company.about;
  return h('section', { class: 'hero' },
    h('div', { class: 'hero__intro', dataset: { scale: heroScale(company) } },
      h('h1', { class: 'hero__name', tabIndex: -1, dir: 'auto' }, company.name),
      company.tagline !== undefined && text('p', 'hero__statement', company.tagline),
    ),
    intro !== undefined && text('p', 'lead', intro),
    groups.length > 0 && h('nav', { class: 'hero__summary', aria: { label: 'Projects by status' } },
      h('p', { class: 'hero__total' }, projectCount(site.projects.length)),
      h('ul', { class: 'hero__jumps' }, groups.map(([group, section]) => h('li', null, jumpButton(group, section)))),
    ),
  );
}

/** The projects of one status under a plain-words heading, which also names the section for screen readers. */
function groupSection(group: StatusGroup, index: number): HTMLElement {
  const titleId = `group-${index}-title`;
  return h('section', {
    class: 'group section--split', dataset: { group: group.key, status: group.kind }, aria: { labelledby: titleId },
  },
    h('div', { class: 'section__head' },
      h('h2', { id: titleId, class: 'group__title' },
        icon(`status-${group.kind}`), h('span', { dir: 'auto' }, group.heading)),
      h('p', { class: 'section__note' }, projectCount(group.projects.length)),
    ),
    h('div', { class: 'group__list' }, group.projects.map(projectCard)),
  );
}

function aboutSection(company: Company): HTMLElement {
  return h('section', { id: 'about', class: 'about section--split', aria: { labelledby: 'about-title' } },
    h('div', { class: 'section__head' }, h('h2', { id: 'about-title' }, 'About')),
    h('div', { class: 'about__body' },
      company.about.length > 0 && h('div', { class: 'prose' }, company.about.map((p) => h('p', { dir: 'auto' }, p))),
      linkList(contactLinks(company)),
    ),
  );
}

/**
 * The home page: hero, every project grouped by status, and the company.
 * The header's section controls look for #projects and #about, so each id exists
 * under the same condition as its control: any project at all, and hasAbout().
 */
export function homeView(site: Site): View {
  const { company } = site;
  const groups = site.groups.map((group, i): [StatusGroup, HTMLElement] => [group, groupSection(group, i)]);
  return {
    title: company.name,
    node: h('div', { class: 'container home' },
      hero(site, groups),
      groups.length > 0
        ? h('section', { id: 'projects', class: 'projects', aria: { label: 'Projects' } }, groups.map(([, section]) => section))
        : h('p', { class: 'projects-empty' }, 'No projects yet.'),
      hasAbout(company) && aboutSection(company),
    ),
  };
}
