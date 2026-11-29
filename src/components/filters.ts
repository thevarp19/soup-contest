import type { Project, Site, StatusGroup } from '../data/types';
import { h } from '../dom';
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

/** Empties the search and lifts every filter, on the page and for the rest of the session. */
export function clearFilters(): void {
  session = NONE;
  sync?.();
}

/**
 * A toggle for one status: the icon of that status, its label and how many projects have it.
 * While it is pressed the icon gives way to a check mark, so "on" does not rest on colour alone.
 */
function statusToggle(group: StatusGroup, onPress: () => void): HTMLButtonElement {
  const n = group.projects.length;
  return h('button', {
    type: 'button', class: 'btn filters__status', dataset: { status: group.kind }, on: { click: onPress },
  },
    icon(`status-${group.kind}`), icon('check'),
    h('span', { dir: 'auto' }, group.label), ' ',
    h('span', { class: 'filters__n' }, String(n), h('span', { class: 'visually-hidden' }, n === 1 ? ' project' : ' projects')),
  );
}

/**
 * Search field, one toggle per status and, when there is more than one category, a category select.
 * `onChange` gets the state once when the bar is built (the one remembered from earlier in the
 * session) and again after every change; the bar itself hides nothing.
 */
export function filtersBar(site: Site, onChange: (state: FilterState) => void): HTMLElement {
  const total = site.projects.length;
  const hasCategories = site.categories.length > 1;

  // A remembered choice this page has no control for is dropped: nothing is hidden without a visible reason.
  session = {
    query: session.query,
    status: site.groups.some((group) => group.key === session.status) ? session.status : null,
    category: hasCategories && site.categories.some((c) => c === session.category) ? session.category : null,
  };

  const set = (change: Partial<FilterState>): void => {
    session = { ...session, ...change };
    render();
    onChange(session);
  };

  const input = h('input', {
    id: 'project-search', class: 'filters__input', type: 'search',
    attrs: { placeholder: 'Name, topic or keyword', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search' },
    on: {
      input: () => set({ query: input.value }),
      keydown: (event) => {
        if (event.key !== 'Escape' || input.value === '') return;
        event.preventDefault();
        set({ query: '' });
      },
    },
  });

  const select = h('select', {
    id: 'project-category', class: 'filters__select',
    on: { change: () => set({ category: select.value === '' ? null : select.value }) },
  },
    h('option', { attrs: { value: '' } }, 'All categories'),
    site.categories.map((category) => {
      const option = h('option', { dir: 'auto' });
      option.value = category;
      option.textContent = category;
      return option;
    }),
  );

  const toggles = site.groups.map((group): [string, HTMLButtonElement] =>
    [group.key, statusToggle(group, () => set({ status: session.status === group.key ? null : group.key }))]);

  // Always on the page so that screen readers hear it change; seen only while something is filtered.
  const count = h('p', { class: 'filters__count', aria: { live: 'polite' } });
  const clear = h('button', {
    type: 'button', class: 'btn',
    on: { click: () => { set(NONE); input.focus(); } },
  }, 'Clear filters');
  const result = h('div', { class: 'filters__result' }, count, clear);

  function render(): void {
    const active = isActive(session);
    const shown = site.projects.filter((project) => matches(project, session)).length;
    if (input.value !== session.query) input.value = session.query;
    select.value = session.category ?? '';
    for (const [key, toggle] of toggles) toggle.setAttribute('aria-pressed', String(session.status === key));
    count.textContent = shown === 0 ? 'No projects match.' : `Showing ${shown} of ${total} projects`;
    count.classList.toggle('visually-hidden', !active);
    clear.hidden = !active;
    result.toggleAttribute('data-empty', active && shown === 0);
  }

  sync = () => set({});
  sync();

  return h('div', { class: 'filters', role: 'search' },
    h('label', { class: 'filters__label', attrs: { for: input.id } }, icon('search'), 'Find a project'),
    h('div', { class: 'filters__controls' },
      h('div', { class: 'filters__fields' },
        input,
        hasCategories && h('div', { class: 'filters__category' },
          h('label', { class: 'label', attrs: { for: select.id } }, 'Category'), select),
      ),
      h('div', { class: 'filters__statuses', role: 'group', aria: { label: 'Status' } }, toggles.map(([, toggle]) => toggle)),
      result,
    ),
  );
}
