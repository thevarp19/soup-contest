import { clearFilters, filtersBar, matches, type FilterState } from '../components/filters';
import { icon } from '../components/icons';
import { linkList } from '../components/link-list';
import { projectCard } from '../components/project-card';
import { contactLinks, hasAbout } from '../data/about';
import type { Company, Project, Site, StatusGroup, StatusKind } from '../data/types';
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

/** With fewer projects than this they are all in view at once, and a search field would only stand in the way. */
const FILTERS_FROM = 4;

/** One status on the page: its section, the line that counts its projects, and the card of each of them. */
interface GroupRow { group: StatusGroup; section: HTMLElement; note: HTMLElement; cards: [Project, HTMLElement][] }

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

/**
 * A count of one status; pressing it scrolls to that group of projects.
 * The count promises the whole group, so if a filter hides any of it the filters are cleared first.
 */
function jumpButton({ group, section, cards }: GroupRow): HTMLElement {
  const words = SUMMARY_WORDS[group.kind];
  return h('button', {
    type: 'button', class: 'status-jump', dataset: { status: group.kind },
    on: {
      click: () => {
        if (cards.some(([, card]) => card.hidden)) clearFilters();
        reveal(section);
      },
    },
  },
    icon(`status-${group.kind}`),
    h('span', { class: 'status-jump__text' },
      h('strong', null, String(group.projects.length)), ' ',
      words !== undefined ? h('span', null, words) : h('span', { dir: 'auto' }, group.label)),
    icon('arrow-down'),
  );
}

/** What the company is, in its own words, and how many of its projects are ready. */
function hero(site: Site, rows: GroupRow[]): HTMLElement {
  const { company } = site;
  const [intro] = company.about;
  return h('section', { class: 'hero' },
    h('div', { class: 'hero__intro', dataset: { scale: heroScale(company) } },
      h('h1', { class: 'hero__name', tabIndex: -1, dir: 'auto' }, company.name),
      company.tagline !== undefined && text('p', 'hero__statement', company.tagline),
    ),
    intro !== undefined && text('p', 'lead', intro),
    rows.length > 0 && h('nav', { class: 'hero__summary', aria: { label: 'Projects by status' } },
      h('p', { class: 'hero__total' }, projectCount(site.projects.length)),
      h('ul', { class: 'hero__jumps' }, rows.map((row) => h('li', null, jumpButton(row)))),
    ),
  );
}

/** The projects of one status under a plain-words heading, which also names the section for screen readers. */
function groupSection(group: StatusGroup, index: number, note: HTMLElement, list: HTMLElement): HTMLElement {
  const titleId = `group-${index}-title`;
  return h('section', {
    class: 'group section--split', dataset: { group: group.key, status: group.kind }, aria: { labelledby: titleId },
  },
    h('div', { class: 'section__head' },
      h('h2', { id: titleId, class: 'group__title' },
        icon(`status-${group.kind}`), h('span', { dir: 'auto' }, group.heading)),
      note,
    ),
    list,
  );
}

/**
 * One status on the page. Like a card, a section never costs the page its projects:
 * if it cannot be built, its cards go on the page without the heading.
 */
function groupRow(group: StatusGroup, index: number): GroupRow {
  const cards = group.projects.map((project): [Project, HTMLElement] => [project, projectCard(project)]);
  const note = h('p', { class: 'section__note' }, projectCount(cards.length));
  const list = h('div', { class: 'group__list' }, cards.map(([, card]) => card));
  let section: HTMLElement;
  try {
    section = groupSection(group, index, note, list);
  } catch {
    section = h('section', { class: 'group' }, list);
  }
  return { group, section, note, cards };
}

/**
 * Shows the cards of the projects that match and hides the rest, and with them any group left without a card.
 * A group shown in part says so in its count: "2 of 5 projects".
 */
function applyFilters(rows: GroupRow[], state: FilterState): void {
  for (const { section, note, cards } of rows) {
    let shown = 0;
    for (const [project, card] of cards) {
      card.hidden = !matches(project, state);
      if (!card.hidden) shown += 1;
    }
    section.hidden = shown === 0;
    const all = projectCount(cards.length);
    note.textContent = shown === cards.length || shown === 0 ? all : `${shown} of ${all}`;
  }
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
 * The home page: hero, search and filters, every project grouped by status, and the company.
 * The header's section controls look for #projects and #about, so each id exists
 * under the same condition as its control: any project at all, and hasAbout().
 * Every card is always in the page; filtering only hides, and nothing is filtered on a first visit.
 */
export function homeView(site: Site): View {
  const { company } = site;
  const rows = site.groups.map(groupRow);
  const filters = site.projects.length >= FILTERS_FROM && filtersBar(site, (state) => applyFilters(rows, state));
  return {
    title: company.name,
    node: h('div', { class: 'container home' },
      hero(site, rows),
      rows.length > 0
        ? h('section', { id: 'projects', class: filters ? 'projects projects--filters' : 'projects', aria: { label: 'Projects' } },
          filters, rows.map(({ section }) => section))
        : h('p', { class: 'projects-empty' }, 'No projects yet.'),
      hasAbout(company) && aboutSection(company),
    ),
  };
}
