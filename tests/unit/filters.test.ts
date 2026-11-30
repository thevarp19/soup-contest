import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearFilters, filtersBar, matches, projectCount, type FilterState } from '../../src/components/filters';
import { normalizeSite } from '../../src/data/normalize';
import type { Project, Site } from '../../src/data/types';
import { homeView } from '../../src/views/home';
import realRaw from '../../public/site.json?raw';

const BASE = 'http://127.0.0.1:8000/site.json';
const load = (raw: unknown): Site => normalizeSite(raw, BASE);
const site = (projects: unknown[]): Site => load({ company: { name: 'Acme' }, projects });
const project = (raw: Record<string, unknown>): Project => site([raw]).projects[0]!;
const state = (part: Partial<FilterState> = {}): FilterState => ({ query: '', status: null, category: null, ...part });

const STATUSES = ['released', 'beta', 'in_development', 'archived', 'sunset_2027'];
const CATEGORIES = ['Research', 'Security', 'Service', undefined];
/** 40 projects: 8 of each of five statuses (one of them unknown), 10 in each of three categories and 10 in none. */
const forty = site(Array.from({ length: 40 }, (_, i) => ({
  id: `p-${i}`,
  name: `Project ${String.fromCharCode(65 + (i % 26))}${i}`,
  status: STATUSES[i % 5],
  category: CATEGORIES[i % 4],
  tagline: i % 2 === 0 ? 'Works offline' : 'Needs a network',
  summary: `Summary of entry ${i}.`,
  tags: [`tag${i}x`],
})));

/** The home view on the page, with handles to what a reader sees and uses. */
function mount(s: Site) {
  const { node } = homeView(s);
  document.body.replaceChildren(node);
  const q = <T extends HTMLElement>(selector: string): T | null => node.querySelector<T>(selector);
  const all = <T extends HTMLElement>(selector: string): T[] => [...node.querySelectorAll<T>(selector)];
  const cardOf = (p: Project): HTMLElement => q(`article[data-project-key="${p.key}"]`)!;
  return {
    node, q, all,
    bar: q('.filters'),
    input: q<HTMLInputElement>('input[type="search"]')!,
    select: q<HTMLSelectElement>('.filters select'),
    statusButtons: all<HTMLButtonElement>('.filters button[aria-pressed]'),
    live: q('.filters [aria-live="polite"]')!,
    /** The words in the live region: the count of what is shown, or nothing while no filter is on. */
    said: (): string => q('.filters [aria-live="polite"] .filters__count')?.textContent ?? '',
    /** The way back to all projects. It is on the page only while something is filtered. */
    clearButton: (): HTMLButtonElement | undefined =>
      all<HTMLButtonElement>('.filters button').find((b) => b.textContent === 'Clear filters'),
    shown: (): Project[] => s.projects.filter((p) => !cardOf(p).hidden),
    shownGroups: (): (string | undefined)[] =>
      all('section[data-group]').filter((el) => !el.hidden).map((el) => el.dataset.group),
    type(value: string): void {
      this.input.value = value;
      this.input.dispatchEvent(new Event('input', { bubbles: true }));
    },
    choose(value: string): void {
      this.select!.value = value;
      this.select!.dispatchEvent(new Event('change', { bubbles: true }));
    },
  };
}


// jsdom has no scrollIntoView; every test gets a stub and the prototype is put back afterwards.
const scrollIntoView = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');

beforeEach(() => {
  clearFilters();
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  if (scrollIntoView) Object.defineProperty(Element.prototype, 'scrollIntoView', scrollIntoView);
  else delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

describe('matches', () => {
  const p = project({
    id: 'cli', name: 'Acme CLI', status: 'beta', tagline: 'Fine-tune models', summary: 'Runs on a laptop',
    audience: 'Researchers', category: 'Developer tool', tags: ['LoRA', 'training'], description: 'Hidden depths.',
  });
  const unknown = project({ id: 'old', name: 'Old', status: 'sunset_2027' });
  const bare = project({ id: 'bare', name: 'Bare' });

  it.each<[string, Project, Partial<FilterState>, boolean]>([
    ['no filter at all', p, {}, true],
    ['whitespace is not a query', p, { query: '  \t ' }, true],
    ['name, in any case', p, { query: 'aCME' }, true],
    ['tagline', p, { query: 'fine-tune' }, true],
    ['summary', p, { query: 'LAPTOP' }, true],
    ['audience', p, { query: 'researchers' }, true],
    ['category words', p, { query: 'developer' }, true],
    ['a tag', p, { query: 'lora' }, true],
    ['the status label', p, { query: 'beta' }, true],
    ['every term, each in a different field', p, { query: '  cli   LAPTOP lora ' }, true],
    ['one term of two is nowhere', p, { query: 'cli desktop' }, false],
    ['text that is not on the card or in the tags', p, { query: 'depths' }, false],
    ['its status key', p, { status: 'beta' }, true],
    ['another status key', p, { status: 'released' }, false],
    ['its category', p, { category: 'Developer tool' }, true],
    ['part of its category is not its category', p, { category: 'Developer' }, false],
    ['query, status and category together', p, { query: 'acme train', status: 'beta', category: 'Developer tool' }, true],
    ['together, but the status differs', p, { query: 'acme', status: 'archived', category: 'Developer tool' }, false],
    ['together, but the category differs', p, { query: 'acme', status: 'beta', category: 'Research' }, false],
    ['together, but the query misses', p, { query: 'nope', status: 'beta', category: 'Developer tool' }, false],
    ['an unknown status by its raw value', unknown, { status: 'sunset_2027' }, true],
    ['an unknown status is not the kind "other"', unknown, { status: 'other' }, false],
    ['an unknown status by typing it', unknown, { query: 'SUNSET' }, true],
    ['a missing status by its stand-in key', bare, { status: 'Status unknown' }, true],
    ['no category never equals a chosen one', bare, { category: 'Research' }, false],
    ['absent fields are not searched as "undefined"', bare, { query: 'undefined' }, false],
  ])('%s', (_name, subject, part, expected) => {
    expect(matches(subject, state(part))).toBe(expected);
  });
});

describe('the bar on the home page', () => {
  it('on load hides nothing and says nothing', () => {
    const page = mount(forty);
    expect(page.bar).not.toBeNull();
    expect(page.all('article[data-project-key]')).toHaveLength(40);
    expect(page.all('[hidden]').filter((el) => el.matches('article, section'))).toEqual([]);
    expect(page.shown()).toHaveLength(40);
    for (const p of forty.projects) expect(page.node.textContent).toContain(p.name);
    expect(page.input.value).toBe('');
    expect(page.said()).toBe('');
    expect(page.clearButton()).toBeUndefined();
    expect(page.statusButtons.map((b) => b.getAttribute('aria-pressed'))).toEqual(Array(5).fill('false'));
  });

  it('is the first thing in the projects section: a named search region with a labelled field', () => {
    const page = mount(forty);
    expect(page.q('#projects')!.firstElementChild).toBe(page.bar);
    expect(page.bar!.getAttribute('role')).toBe('search');
    expect(page.bar!.getAttribute('aria-label')).toBe('Find a project');
    const label = page.q<HTMLLabelElement>(`label[for="${page.input.id}"]`)!;
    expect(label.textContent).toBe('Search');
    expect(label.hidden).toBe(false);
  });

  it('keeps the count line next to the fields, ahead of the status toggles', () => {
    const page = mount(forty);
    const after = (a: Node, b: Node): boolean => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(after(page.input, page.live)).toBe(true);
    expect(after(page.select!, page.live)).toBe(true);
    expect(after(page.live, page.statusButtons[0]!)).toBe(true);
    // The count and the way back are both in that line, in this order, while a filter is on.
    page.type('acme');
    expect([...page.live.children].map((el) => el.textContent)).toEqual([page.said(), 'Clear filters']);
    expect(page.clearButton()!.parentElement).toBe(page.live);
  });

  it('a query of nothing but spaces filters nothing and shows no count', () => {
    const page = mount(forty);
    page.type('  \t  ');
    expect(page.shown()).toHaveLength(40);
    expect(page.shownGroups()).toHaveLength(5);
    expect(page.said()).toBe('');
    expect(page.clearButton()).toBeUndefined();
  });

  it('typing hides the cards that do not match and the groups left empty', () => {
    const page = mount(forty);
    page.type('TAG13X');
    expect(page.shown().map((p) => p.id)).toEqual(['p-13']);
    expect(page.shownGroups()).toEqual(['archived']);
    expect(page.all('article[data-project-key]')).toHaveLength(40);
    expect(page.said()).toBe('Showing 1 of 40 projects');
    expect(page.said()).not.toBe('');
    expect(page.clearButton()).toBeDefined();

    page.type('offline project');
    const expected = forty.projects.filter((p) => p.tagline === 'Works offline');
    expect(expected).toHaveLength(20);
    expect(page.shown()).toEqual(expected);
    expect(page.said()).toBe('Showing 20 of 40 projects');
  });

  it('a group shown in part counts what is shown, and its full count again once the filter is gone', () => {
    const page = mount(forty);
    const notes = (): (string | null)[] => page.all('section[data-group]').filter((el) => !el.hidden)
      .map((el) => el.querySelector('.section__note')!.textContent);
    expect(notes()).toEqual(Array(5).fill('8 projects'));
    page.type('offline');
    expect(notes()).toEqual(Array(5).fill('4 of 8 projects'));
    page.statusButtons[1]!.click();
    page.type('');
    expect(notes()).toEqual(['8 projects']);
    page.clearButton()!.click();
    expect(notes()).toEqual(Array(5).fill('8 projects'));
  });

  it('with no match says so and offers to clear, which restores everything', () => {
    const page = mount(forty);
    page.type('zzzz');
    expect(page.shown()).toEqual([]);
    expect(page.shownGroups()).toEqual([]);
    expect(page.said()).toBe('No projects match.');
    expect(page.said()).not.toBe('');

    page.clearButton()!.click();
    expect(page.shown()).toHaveLength(40);
    expect(page.shownGroups()).toEqual(forty.groups.map((g) => g.key));
    expect(page.input.value).toBe('');
    expect(page.said()).toBe('');
    expect(page.clearButton()).toBeUndefined();
    expect(document.activeElement).toBe(page.input);
  });

  it('Escape in the search field empties it, and is left alone when the field is already empty', () => {
    const page = mount(forty);
    const escape = (): KeyboardEvent => {
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      page.input.dispatchEvent(event);
      return event;
    };
    page.type('zzzz');
    expect(escape().defaultPrevented).toBe(true);
    expect(page.input.value).toBe('');
    expect(page.shown()).toHaveLength(40);
    expect(escape().defaultPrevented).toBe(false);
  });

  it('keeps the live region on the page and holds nothing in it while nothing is filtered', () => {
    const page = mount(forty);
    const region = page.live;
    expect(region.className).toBe('filters__result');
    expect(region.hidden).toBe(false);
    expect(region.childNodes).toHaveLength(0);

    page.statusButtons[1]!.click();
    expect(page.live).toBe(region);
    expect(region.textContent).toBe('Showing 8 of 40 projectsClear filters');

    // A second change rewrites the words in place: the line is not built again.
    const words = region.firstElementChild;
    page.type('acme');
    expect(region.firstElementChild).toBe(words);
    expect(region.children).toHaveLength(2);

    page.clearButton()!.click();
    expect(region.childNodes).toHaveLength(0);
    expect(region.isConnected).toBe(true);
  });

  it('says nothing when it is built, even with a remembered filter: the words are there before the region is on the page', () => {
    const first = mount(forty);
    first.statusButtons[1]!.click();
    const bar = filtersBar(forty, () => {});
    expect(bar.isConnected).toBe(false);
    expect(bar.querySelector('[aria-live] .filters__count')!.textContent).toBe('Showing 8 of 40 projects');
  });

  it('has one status toggle per group, with its label and count', () => {
    const page = mount(forty);
    expect(page.statusButtons.map((b) => b.textContent)).toEqual([
      'Available now 8', 'Beta 8', 'In development 8', 'Archived 8', 'sunset_2027 8',
    ]);
    for (const b of page.statusButtons) expect(b.getAttribute('type')).toBe('button');
  });

  it('names each status toggle with what its number counts, in words that are not on screen', () => {
    const page = mount(forty);
    expect(page.statusButtons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Available now 8 projects', 'Beta 8 projects', 'In development 8 projects', 'Archived 8 projects',
      'sunset_2027 8 projects',
    ]);
    const one = mount(site([{ name: 'A', status: 'beta' }, { name: 'B' }, { name: 'C' }, { name: 'D' }]));
    expect(one.statusButtons.map((b) => b.getAttribute('aria-label'))).toEqual(['Beta 1 project', 'Status unknown 3 projects']);
    // The name starts with the words on the button, so it can be spoken to press it.
    for (const b of [...page.statusButtons, ...one.statusButtons]) expect(b.getAttribute('aria-label')).toContain(b.textContent!);
    expect(page.bar!.querySelector('.visually-hidden')).toBeNull();
  });

  it('has no status toggles when every project has the same status', () => {
    const same = mount(site([
      { name: 'A', status: 'beta', category: 'One' }, { name: 'B', status: 'beta', category: 'Two' },
      { name: 'C', status: 'beta' }, { name: 'D', status: 'beta' },
    ]));
    expect(same.bar).not.toBeNull();
    expect(same.statusButtons).toEqual([]);
    expect(same.q('.filters [role="group"]')).toBeNull();
    expect(same.bar!.textContent).not.toContain('Status');
    expect(same.select).not.toBeNull();
    same.type('one');
    expect(same.shown().map((p) => p.name)).toEqual(['A']);
  });

  it('names the group of status toggles with its visible label', () => {
    const page = mount(forty);
    const group = page.q('.filters [role="group"]')!;
    const label = document.getElementById(group.getAttribute('aria-labelledby')!)!;
    expect(label.textContent).toBe('Status');
    expect(label.hidden).toBe(false);
    expect(group.contains(page.statusButtons[4]!)).toBe(true);
  });

  it('a status toggle shows only that status, one at a time, and lifts when pressed again', () => {
    const page = mount(forty);
    const [, beta, , , unknown] = page.statusButtons;
    beta!.click();
    expect(page.statusButtons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false', 'false', 'false']);
    expect(page.shown()).toEqual(forty.projects.filter((p) => p.status.key === 'beta'));
    expect(page.shownGroups()).toEqual(['beta']);
    expect(page.said()).toBe('Showing 8 of 40 projects');

    unknown!.click();
    expect(page.statusButtons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false', 'false', 'true']);
    expect(page.shown()).toEqual(forty.projects.filter((p) => p.status.key === 'sunset_2027'));
    expect(page.shownGroups()).toEqual(['sunset_2027']);

    unknown!.click();
    expect(page.statusButtons.map((b) => b.getAttribute('aria-pressed'))).toEqual(Array(5).fill('false'));
    expect(page.shown()).toHaveLength(40);
  });

  it('offers the categories in a labelled select and narrows to the chosen one', () => {
    const page = mount(forty);
    const select = page.select!;
    expect(page.q(`label[for="${select.id}"]`)!.textContent).toBe('Category');
    expect([...select.options].map((o) => o.textContent)).toEqual(['All categories', 'Research', 'Security', 'Service']);
    expect(select.value).toBe('');
    expect(select.getAttribute('autocomplete')).toBe('off');

    page.choose('Security');
    expect(page.shown()).toEqual(forty.projects.filter((p) => p.category === 'Security'));
    expect(page.said()).toBe('Showing 10 of 40 projects');

    page.statusButtons[1]!.click();
    page.type('offline');
    const expected = forty.projects.filter((p) => p.category === 'Security' && p.status.key === 'beta' && p.tagline === 'Works offline');
    expect(page.shown()).toEqual(expected);

    page.choose('');
    expect(page.shown()).toEqual(forty.projects.filter((p) => p.status.key === 'beta' && p.tagline === 'Works offline'));
  });

  it('has no category select unless there are at least two categories', () => {
    const four = (categories: (string | undefined)[]): Site =>
      site(categories.map((category, i) => ({ id: `p${i}`, name: `P${i}`, category })));
    expect(mount(four([undefined, undefined, undefined, undefined])).select).toBeNull();
    expect(mount(four(['Research', 'Research', undefined, 'Research'])).select).toBeNull();
    expect(mount(four(['Research', 'Security', undefined, 'Research'])).select).not.toBeNull();
  });

  it('shows markup in status and category names as literal text', () => {
    const page = mount(site([
      { name: 'A', status: '<b>bold</b>', category: '<i>one</i>' },
      { name: 'B', status: '<img src=x onerror=alert(1)>', category: '<script>two</script>' },
      { name: 'C' }, { name: 'D' },
    ]));
    expect(page.bar!.querySelector('b, i, img, script')).toBeNull();
    expect(page.statusButtons.map((b) => b.textContent)).toEqual(
      ['<b>bold</b> 1', '<img src=x onerror=alert(1)> 1', 'Status unknown 2']);
    expect(page.statusButtons[0]!.getAttribute('aria-label')).toBe('<b>bold</b> 1 project');
    expect([...page.select!.options].map((o) => o.textContent)).toEqual(['All categories', '<i>one</i>', '<script>two</script>']);
    page.choose('<script>two</script>');
    expect(page.shown().map((p) => p.name)).toEqual(['B']);
  });

  it('keeps the choice for the session: a rebuilt home view starts from it', () => {
    const first = mount(forty);
    first.type('offline');
    first.statusButtons[0]!.click();
    first.choose('Research');
    const expected = first.shown();
    expect(expected.length).toBeGreaterThan(0);
    expect(expected.length).toBeLessThan(40);

    const again = mount(forty);
    expect(again.input.value).toBe('offline');
    expect(again.select!.value).toBe('Research');
    expect(again.statusButtons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false', 'false', 'false']);
    expect(again.shown()).toEqual(expected);
    expect(again.said()).toBe(`Showing ${expected.length} of 40 projects`);
    expect(again.said()).not.toBe('');
    expect(again.clearButton()).toBeDefined();
  });

  it('drops a remembered choice that the data on the page cannot offer', () => {
    const first = mount(forty);
    first.statusButtons[4]!.click();
    first.choose('Security');
    const other = mount(site([{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }]));
    expect(other.shown()).toHaveLength(4);
    expect(other.said()).toBe('');
  });

  it('drops a remembered category when the page offers other categories, and a remembered status likewise', () => {
    const first = mount(forty);
    first.choose('Security');
    first.statusButtons[4]!.click();
    const other = mount(site([
      { name: 'A', status: 'beta', category: 'Fruit' }, { name: 'B', status: 'beta', category: 'Roots' },
      { name: 'C', status: 'archived', category: 'Fruit' }, { name: 'D', status: 'archived' },
    ]));
    expect(other.select!.value).toBe('');
    expect(other.statusButtons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false']);
    expect(other.shown()).toHaveLength(4);
    expect(other.said()).toBe('');
    expect(other.clearButton()).toBeUndefined();
  });

  it('is there from four projects on, and not for fewer', () => {
    const few = mount(site([{ name: 'A' }, { name: 'B', status: 'beta' }, { name: 'C' }]));
    expect(few.bar).toBeNull();
    expect(few.q('input, select')).toBeNull();
    expect(few.shown()).toHaveLength(3);
    expect(mount(site([{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }])).bar).not.toBeNull();
    const real = load(JSON.parse(realRaw));
    const page = mount(real);
    expect(page.bar).not.toBeNull();
    expect(page.shown()).toHaveLength(real.projects.length);
  });
});

describe('status counts in the hero and the filters', () => {
  const jump = (page: ReturnType<typeof mount>, i: number): HTMLButtonElement => page.all<HTMLButtonElement>('.hero button')[i]!;
  const groupOf = (page: ReturnType<typeof mount>, key: string): HTMLElement => page.q(`section[data-group="${key}"]`)!;

  it('a count whose group is filtered away clears the filters, then goes to the group', () => {
    const page = mount(forty);
    page.statusButtons[1]!.click();
    expect(groupOf(page, 'released').hidden).toBe(true);
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    jump(page, 0).click();
    expect(page.shown()).toHaveLength(40);
    expect(page.statusButtons.map((b) => b.getAttribute('aria-pressed'))).toEqual(Array(5).fill('false'));
    expect(scroll.mock.contexts[0]).toBe(groupOf(page, 'released'));
    expect(document.activeElement).toBe(groupOf(page, 'released'));
  });

  it('a count whose group is only partly shown clears the filters too', () => {
    const page = mount(forty);
    page.type('offline');
    expect(groupOf(page, 'beta').hidden).toBe(false);
    jump(page, 1).click();
    expect(page.input.value).toBe('');
    expect(page.shown()).toHaveLength(40);
    expect(document.activeElement).toBe(groupOf(page, 'beta'));
  });

  it('a count whose group is shown in full leaves the filters alone', () => {
    const page = mount(forty);
    page.statusButtons[1]!.click();
    jump(page, 1).click();
    expect(page.statusButtons[1]!.getAttribute('aria-pressed')).toBe('true');
    expect(page.shown()).toHaveLength(8);
    expect(document.activeElement).toBe(groupOf(page, 'beta'));
  });
});

describe('filtersBar', () => {
  it('reports the state once when built and after every change', () => {
    const onChange = vi.fn();
    const bar = filtersBar(forty, onChange);
    expect(onChange.mock.calls).toEqual([[state()]]);
    const input = bar.querySelector('input')!;
    input.value = 'Offline';
    input.dispatchEvent(new Event('input'));
    expect(onChange).toHaveBeenLastCalledWith(state({ query: 'Offline' }));
    bar.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')[4]!.click();
    expect(onChange).toHaveBeenLastCalledWith(state({ query: 'Offline', status: 'sunset_2027' }));
    clearFilters();
    expect(onChange).toHaveBeenLastCalledWith(state());
    expect(onChange).toHaveBeenCalledTimes(4);
  });

  it('never has an element that is empty of both text and media, but for the live region while it is idle', () => {
    const bar = filtersBar(forty, () => {});
    expect(bar.querySelector('[aria-live]')!.textContent).toBe('');
    for (const el of bar.querySelectorAll('div, p, span, label, button, option')) {
      if (el.matches('[aria-live]')) continue;
      const filled = el.textContent!.trim() !== '' || el.querySelector('svg, input, select') !== null;
      expect(filled, el.outerHTML.slice(0, 120)).toBe(true);
    }
    expect(bar.textContent).not.toMatch(/\bnull\b|\bundefined\b/);
  });
});

describe('projectCount', () => {
  it('says a number of projects in words', () => {
    expect([0, 1, 2, 40].map(projectCount)).toEqual(['0 projects', '1 project', '2 projects', '40 projects']);
  });
});
