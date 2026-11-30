import type { Project, Site, StatusGroup } from '../data/types';
import { clear, h, text } from '../dom';
import { icon } from './icons';

/** What the reader is looking for. `status` is a Status.key, `category` a category as written in the data. */
export interface FilterState { query: string; status: string | null; category: string | null }

const NONE: FilterState = { query: '', status: null, category: null };

/** The reader's choice. It lives for the session, so the home view starts from it when the reader comes back. */
let session: FilterState = NONE;

/** Redraws the bar built last from `session` and reports it. */
let sync: (() => void) | undefined;

/** Same letters whatever the case or the way an accent was typed. */
const fold = (value: string): string => value.normalize('NFKC').toLowerCase();

const terms = (query: string): string[] => fold(query).split(/\s+/).filter((term) => term !== '');

const isActive = (state: FilterState): boolean =>
  terms(state.query).length > 0 || state.status !== null || state.category !== null;

/** True when the project has the chosen status and category and every word of the query appears in its text. */
export function matches(project: Project, state: FilterState): boolean {
  if (state.status !== null && project.status.key !== state.status) return false;
  if (state.category !== null && project.category !== state.category) return false;
  const words = terms(state.query);
  if (words.length === 0) return true;
  const { name, tagline, summary, audience, category, tags, status } = project;
  const haystack = fold([name, tagline, summary, audience, category, ...tags, status.label]
    .filter((part) => part !== undefined).join('\n'));
  return words.every((word) => haystack.includes(word));
}

/** A number of projects in words: "1 project", "12 projects". */
export const projectCount = (n: number): string => (n === 1 ? '1 project' : `${n} projects`);

/** Empties the search and lifts every filter, on the page and for the rest of the session. */
export function clearFilters(): void {
  session = NONE;
  sync?.();
}

/**
 * A toggle for one status: an icon, its label and how many projects have it.
 * While it is pressed the icon gives way to a check mark, so "on" does not rest on colour alone.
 * On screen the count is a bare number; the name of the button says what it counts.
 */
function statusToggle(group: StatusGroup, onPress: () => void): HTMLButtonElement {
  const n = group.projects.length;
  return h('button', {
    type: 'button', class: 'btn filters__status', on: { click: onPress },
    aria: { label: `${group.label} ${projectCount(n)}` },
  },
    icon(`status-${group.kind}`), icon('check'),
    text('span', null, group.label), ' ',
    h('span', { class: 'filters__n' }, String(n)),
  );
}

function categorySelect(categories: string[], onChoose: (category: string | null) => void): HTMLSelectElement {
  const select = h('select', {
    id: 'project-category', class: 'filters__select', attrs: { autocomplete: 'off' },
    on: { change: () => onChoose(select.value === '' ? null : select.value) },
  },
    h('option', { attrs: { value: '' } }, 'All categories'),
    categories.map((category) => text('option', { attrs: { value: category } }, category)),
  );
  return select;
}

/**
 * Search field and, when there is a choice to make, a category select and one toggle per status.
 * A filter with a single option is not built: one category, or one status for every project.
 * `onChange` gets the state once when the bar is built (the one remembered from earlier in the
 * session) and again after every change; the bar itself hides nothing.
 */
export function filtersBar(site: Site, onChange: (state: FilterState) => void): HTMLElement {
  const total = site.projects.length;
  const categories = site.categories.length > 1 ? site.categories : [];
  const groups = site.groups.length > 1 ? site.groups : [];

  // A remembered choice this page has no control for is dropped: nothing is hidden without a visible reason.
  session = {
    query: session.query,
    status: groups.some((group) => group.key === session.status) ? session.status : null,
    category: categories.some((category) => category === session.category) ? session.category : null,
  };

  const set = (change: Partial<FilterState>): void => {
    session = { ...session, ...change };
    render();
    onChange(session);
  };

  const input = h('input', {
    id: 'project-search', class: 'filters__input', type: 'search',
    attrs: { placeholder: 'Name or keyword', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search' },
    on: {
      input: () => set({ query: input.value }),
      keydown: (event) => {
        if (event.key !== 'Escape' || input.value === '') return;
        event.preventDefault();
        set({ query: '' });
      },
    },
  });

  const select = categories.length > 0 ? categorySelect(categories, (category) => set({ category })) : undefined;

  const toggles = groups.map((group): [string, HTMLButtonElement] =>
    [group.key, statusToggle(group, () => set({ status: session.status === group.key ? null : group.key }))]);

  const count = h('p', { class: 'filters__count' });
  const back = h('button', {
    type: 'button', class: 'filters__clear',
    on: { click: () => { set(NONE); input.focus(); } },
  }, 'Clear filters');

  /*
   * The line under the fields, ahead of the toggles, in view while the reader types: how many projects
   * are shown, and the way back to all of them. It is a live region, so it is always on the page and
   * screen readers hear what is put into it. While nothing is filtered it holds nothing at all,
   * and an element that holds nothing takes no room (components/filters.css).
   */
  const result = h('div', { class: 'filters__result', aria: { live: 'polite' } });

  function render(): void {
    const active = isActive(session);
    const shown = site.projects.filter((project) => matches(project, session)).length;
    if (input.value !== session.query) input.value = session.query;
    if (select) select.value = session.category ?? '';
    for (const [key, toggle] of toggles) toggle.setAttribute('aria-pressed', String(session.status === key));
    count.textContent = shown === 0 ? 'No projects match.' : `Showing ${shown} of ${projectCount(total)}`;
    count.toggleAttribute('data-empty', shown === 0);
    if (!active) clear(result);
    else if (count.parentNode !== result) result.append(count, back);
  }

  sync = () => set({});
  sync();

  return h('div', { class: 'filters', role: 'search', aria: { label: 'Find a project' } },
    h('div', { class: 'filters__main' },
      h('div', { class: 'filters__field filters__field--search' },
        h('label', { class: 'label', attrs: { for: input.id } }, 'Search'), input),
      select && h('div', { class: 'filters__field' },
        h('label', { class: 'label', attrs: { for: select.id } }, 'Category'), select),
      result,
    ),
    toggles.length > 0 && h('div', { class: 'filters__statuses', role: 'group', aria: { labelledby: 'project-status-label' } },
      h('span', { id: 'project-status-label', class: 'label' }, 'Status'),
      toggles.map(([, toggle]) => toggle)),
  );
}
