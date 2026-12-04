import { clearFilters, filtersBar, matches, projectCount, type FilterState } from '../components/filters';
import { cover } from '../components/cover';
import { icon } from '../components/icons';
import { linkList } from '../components/link-list';
import { projectCard } from '../components/project-card';
import { contactLinks, hasAbout } from '../data/about';
import type { Company, Project, Site, StatusGroup } from '../data/types';
import { h, text } from '../dom';
import { projectHref } from '../router';
import { reveal } from '../reveal';
import type { View } from './types';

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
 * A count of one status, "3 available now"; pressing it scrolls to that group of projects.
 * The count promises the whole group, so if a filter hides any of it the filters are cleared first.
 */
function jumpButton({ group, section, cards }: GroupRow): HTMLElement {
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
      h('strong', null, String(group.projects.length)), ' ', text('span', null, group.counted)),
    icon('arrow-down'),
  );
}

/** How many projects the first screen names one by one; the rest are counted and wait below. */
const GLANCE_ROWS = 6;

/**
 * One line of the first screen: the project's mark, its name, its own one-line statement and its status.
 * The name leads to the project's page when it has one. It never throws.
 */
function glanceRow(project: Project): HTMLElement | undefined {
  try {
    return fullGlanceRow(project);
  } catch {
    // Like a card, a line that cannot be built is not worth the page: the card below still names the project.
    return undefined;
  }
}

function fullGlanceRow(project: Project): HTMLElement {
  const { name, tagline, status } = project;
  return h('li', { class: 'glance__item', dataset: { status: status.kind } },
    cover(project, 'thumb'),
    h('div', { class: 'glance__text' },
      project.routable
        ? h('a', { class: 'glance__name', href: projectHref(project.id), dir: 'auto', attrs: { translate: 'no' } }, name)
        : text('span', { class: 'glance__name', attrs: { translate: 'no' } }, name),
      tagline !== undefined && text('span', { class: 'glance__tagline' }, tagline),
    ),
    h('span', { class: 'glance__status' }, icon(`status-${status.kind}`), text('span', null, status.label)),
  );
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * The share of each status, as one bar of coloured segments: how much of the work can be used today.
 * A drawing, hidden from screen readers: the counts are written in the buttons beside it.
 */
function readinessBar(rows: GroupRow[], total: number): SVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  for (const [k, v] of Object.entries({
    class: 'glance__bar', viewBox: '0 0 100 6', preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false',
  })) svg.setAttribute(k, v);
  const gap = rows.length > 1 ? 0.8 : 0;
  const width = 100 - gap * (rows.length - 1);
  let x = 0;
  for (const { group } of rows) {
    const w = (group.projects.length / total) * width;
    const rect = document.createElementNS(SVG_NS, 'rect');
    for (const [k, v] of Object.entries({ x: String(x), y: '0', width: String(w), height: '6', 'data-status': group.kind })) {
      rect.setAttribute(k, v);
    }
    svg.appendChild(rect);
    x += w + gap;
  }
  return svg;
}

/**
 * What the company has made, on the first screen: how many projects, how many of them are ready,
 * and the first of them by name, so a visitor knows what is here before scrolling.
 */
function glance(site: Site, rows: GroupRow[]): HTMLElement {
  const listed = rows.flatMap(({ group }) => group.projects);
  const shown = listed.slice(0, GLANCE_ROWS);
  const more = listed.length - shown.length;
  return h('nav', { class: 'glance hero__summary', aria: { label: 'Projects by status' } },
    h('div', { class: 'glance__head' },
      h('p', { class: 'hero__total' }, projectCount(site.projects.length)),
      readinessBar(rows, listed.length),
      h('ul', { class: 'hero__jumps' }, rows.map((row) => h('li', null, jumpButton(row)))),
    ),
    h('ul', { class: 'glance__list', dataset: { count: String(shown.length) } }, shown.map(glanceRow)),
    more > 0 && h('p', { class: 'glance__more' }, `And ${more} more below.`),
  );
}

/** What the company is, in its own words, and what it has made. */
function hero(site: Site, rows: GroupRow[]): HTMLElement {
  const { company } = site;
  const [intro] = company.about;
  return h('section', { class: 'hero', dataset: { projects: rows.length > 0 ? 'yes' : 'no' } },
    h('div', { class: 'container hero__inner' },
      h('div', { class: 'hero__text' },
        h('div', { class: 'hero__intro', dataset: { scale: heroScale(company) } },
          text('h1', { class: 'hero__name', tabIndex: -1, attrs: { translate: 'no' } }, company.name),
          company.tagline !== undefined && text('p', { class: 'hero__statement' }, company.tagline),
        ),
        intro !== undefined && text('p', { class: 'lead' }, intro),
      ),
      rows.length > 0 && glance(site, rows),
    ),
  );
}

/** The projects of one status under a plain-words heading, which also names the section for screen readers. */
function groupSection(group: StatusGroup, index: number, note: HTMLElement, list: HTMLElement): HTMLElement {
  const titleId = `group-${index}-title`;
  return h('section', {
    class: 'group', dataset: { group: group.key, status: group.kind }, aria: { labelledby: titleId },
  },
    h('div', { class: 'section__head' },
      h('h2', { id: titleId, class: 'group__title' },
        icon(`status-${group.kind}`), text('span', null, group.heading)),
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
      company.about.length > 0 && h('div', { class: 'prose' }, company.about.map((p) => text('p', null, p))),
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
    node: h('div', { class: 'home' },
      hero(site, rows),
      h('div', { class: 'container' },
        rows.length > 0
          ? h('section', { id: 'projects', class: filters ? 'projects projects--filters' : 'projects', aria: { label: 'Projects' } },
            filters, rows.map(({ section }) => section))
          : h('p', { class: 'projects-empty' }, 'No projects yet.'),
        hasAbout(company) && aboutSection(company),
      ),
    ),
  };
}
