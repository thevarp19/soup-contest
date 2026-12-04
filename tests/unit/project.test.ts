import { afterEach, describe, expect, it, vi } from 'vitest';
import { features } from '../../src/components/features';
import { highlights } from '../../src/components/highlights';
import { installBlock } from '../../src/components/install';
import { normalizeSite } from '../../src/data/normalize';
import type { Project, Site } from '../../src/data/types';
import { projectHref } from '../../src/router';
import { projectView } from '../../src/views/project';
import realRaw from '../../public/site.json?raw';
import stressRaw from '../fixtures/site.stress.json?raw';

type Raw = Record<string, unknown>;

const BASE = 'http://127.0.0.1:8000/site.json';
const load = (raw: unknown): Site => normalizeSite(raw, BASE);
/** A site with one project (plus any others), and that project's page. */
const page = (project: Raw, others: Raw[] = []): HTMLElement => {
  const s = load({ company: { name: 'Co' }, projects: [project, ...others] });
  return projectView(s, s.projects[0]!).node;
};

const realData = JSON.parse(realRaw) as { projects: Raw[] };
const stressData = JSON.parse(stressRaw) as { projects: Raw[] };
const real = load(realData);
const stress = load(stressData);

const byId = (s: Site, id: string): Project => {
  const p = s.projects.find((x) => x.id === id);
  if (!p) throw new Error(`missing ${id}`);
  return p;
};
const viewOf = (s: Site, id: string): HTMLElement => projectView(s, byId(s, id)).node;
const texts = (root: ParentNode, selector: string): (string | null)[] =>
  [...root.querySelectorAll(selector)].map((el) => el.textContent);
const headings = (root: ParentNode): (string | null)[] => texts(root, 'h2');
/** The "Details" section of a project page: the list of its plain facts. */
const DETAILS = '[aria-labelledby="project-details-title"]';

/** What a value of the raw file looks like on the page: trimmed text, or nothing when it is absent. */
const shown = (v: unknown): string[] => {
  if (typeof v === 'number' || typeof v === 'boolean') return [String(v)];
  return typeof v === 'string' && v.trim() !== '' ? [v.trim()] : [];
};
const items = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter((x): x is Raw => !!x && typeof x === 'object') : []);

/** Every value the raw project holds that the page has to show, each as the text it must contain. */
function expectedTexts(raw: Raw): string[] {
  const out: string[] = [];
  for (const k of ['name', 'tagline', 'summary', 'audience', 'status', 'status_note', 'category', 'license', 'install', 'updated', 'id', 'image']) {
    out.push(...shown(raw[k]));
  }
  for (const tag of Array.isArray(raw.tags) ? raw.tags : []) out.push(...shown(tag));
  for (const p of shown(raw.description).flatMap((d) => d.split(/\n\s*\n/))) out.push(...shown(p));
  for (const l of items(raw.links)) out.push(...shown(l.label), ...shown(l.url));
  for (const x of items(raw.highlights)) out.push(...shown(x.value), ...shown(x.label));
  for (const f of items(raw.features)) out.push(...shown(f.title), ...shown(f.text));
  return out;
}

const cases = [['real', real, realData.projects], ['stress', stress, stressData.projects]] as const;

describe.each(cases)('projectView for every project of the %s data', (_name, s, rawProjects) => {
  const views = s.projects.map((p) => projectView(s, p));

  it('shows every value the data holds for the project, word for word', () => {
    rawProjects.forEach((raw, i) => {
      const pageText = views[i]!.node.textContent!;
      const wanted = expectedTexts(raw);
      expect(wanted.length).toBeGreaterThan(0);
      for (const value of wanted) expect(pageText, `${String(raw.id)}: ${value.slice(0, 60)}`).toContain(value);
    });
  });

  it('has one h1, the project name, ready to take focus, and a title naming project and company', () => {
    s.projects.forEach((p, i) => {
      const { node, title } = views[i]!;
      const h1 = node.querySelectorAll('h1');
      expect(h1).toHaveLength(1);
      expect(h1[0]!.textContent).toBe(p.name);
      expect(h1[0]!.tabIndex).toBe(-1);
      expect(title).toBe(`${p.name} — ${s.company.name}`);
    });
  });

  it('starts with a way back to all projects', () => {
    for (const { node } of views) {
      const back = node.querySelector('a')!;
      expect(back.textContent).toBe('All projects');
      expect(back.getAttribute('href')).toBe('#/');
    }
  });

  it('never prints null or undefined', () => {
    for (const { node } of views) expect(node.textContent).not.toMatch(/\bnull\b|\bundefined\b/);
  });

  it('has no empty element (the copy status, which fills on use, aside)', () => {
    for (const { node } of views) {
      for (const el of node.querySelectorAll('section, article, header, figure, ul, li, p, dl, dt, dd, div, span, a, button, h2, h3, pre, code, time')) {
        if (el.matches('[aria-live]')) continue;
        const filled = el.textContent!.trim() !== '' || el.querySelector('img, svg') !== null;
        expect(filled, el.outerHTML.slice(0, 120)).toBe(true);
      }
    }
  });

  it('only links to its own pages and to http, https and mailto addresses', () => {
    for (const { node } of views) {
      for (const a of node.querySelectorAll('a')) expect(a.getAttribute('href')).toMatch(/^(#\/|https?:|mailto:)/);
    }
  });

  it('names every section by its heading, and uses each heading once', () => {
    for (const { node } of views) {
      const sections = [...node.querySelectorAll('section')];
      for (const section of sections) {
        expect(section.querySelector('h2')!.id).toBe(section.getAttribute('aria-labelledby'));
      }
      expect(new Set(headings(node)).size).toBe(sections.length);
    }
  });
});

describe('projectView: order and sections', () => {
  it('a full project reads top to bottom in the order of the brief', () => {
    const p = byId(real, 'soup-cli');
    const node = viewOf(real, 'soup-cli');
    const order = [
      'All projects', p.name, 'Available now', p.status.note!, 'Featured', p.tagline!, p.summary!,
      p.highlights[0]!.value!, p.highlights[0]!.label!, 'Install', p.install!, 'Copy', 'Links', p.links[0]!.label,
      'About this project', p.description[0]!, 'Who it is for', p.audience!, 'What it does', p.features[0]!.title!,
      'Details', 'Category', p.category!, 'Tags', p.tags[0]!, 'License', p.license!, 'Last updated', p.updated!,
      'Status', 'released', 'Project ID', 'Related projects', 'Includes', 'Layer streaming',
    ];
    let from = 0;
    for (const part of order) {
      const at = node.textContent!.indexOf(part, from);
      expect(at, part).toBeGreaterThanOrEqual(0);
      from = at + part.length;
    }
    expect(headings(node)).toEqual(
      ['Install', 'Links', 'About this project', 'Who it is for', 'What it does', 'Details', 'Related projects']);
  });

  it('a section without data is not created', () => {
    const bare = viewOf(stress, 'acme-bare');
    expect(headings(bare)).toEqual(['Details']);
    expect(bare.textContent).toBe('All projectsBareAvailable nowDetailsStatusreleasedProject IDacme-bare');
    expect(bare.querySelector('figure, img, pre, button, ul, .lead, time')).toBeNull();

    expect(headings(viewOf(stress, 'acme-nulls'))).toEqual(['Details']);
    expect(headings(viewOf(real, 'soup-zero'))).toEqual(
      ['Links', 'About this project', 'Who it is for', 'What it does', 'Details']);
  });

  it('puts the summary in the lead and each description paragraph in its own paragraph', () => {
    const p = byId(stress, 'acme-long');
    const node = viewOf(stress, 'acme-long');
    expect(node.querySelector('.lead')!.textContent).toBe(p.summary);
    expect(p.description.length).toBeGreaterThan(1);
    expect(texts(node, '.prose p').slice(0, p.description.length)).toEqual(p.description);
  });

  it('lets the browser choose the direction of data text', () => {
    const node = viewOf(stress, 'acme-i18n');
    for (const selector of ['h1', '.project__tagline', '.lead']) {
      expect(node.querySelector(selector)!.getAttribute('dir')).toBe('auto');
    }
  });

  it('sets a short name large and a long one smaller', () => {
    const scale = (name: string): string | undefined => page({ id: 'a', name }).querySelector('h1')!.dataset.scale;
    expect(scale('Soup CLI')).toBe('l');
    expect(scale('Infrastructure')).toBe('m');
    expect(scale('Internationalisation')).toBe('s');
    expect(scale('A name of about forty characters in all')).toBe('m');
    expect(scale(byId(stress, 'acme-long').name)).toBe('s');
    expect(scale('W'.repeat(60))).toBe('s');
  });
});

describe('projectView: line breaks of the data', () => {
  it('keeps a single line break inside a text, and makes paragraphs of empty lines only', () => {
    const node = page({
      id: 'a', name: 'A', tagline: 'First line\nsecond line', summary: 'One\ntwo', audience: 'Teams\nand people',
      status: 'beta', status_note: 'Note\nmore', description: 'Para one, line one\nline two\n\nPara two',
      features: [{ title: 'T', text: 'Does this\nand that' }], install: 'first --flag\nsecond',
    });
    expect(node.querySelector('.project__tagline')!.textContent).toBe('First line\nsecond line');
    expect(node.querySelector('.lead')!.textContent).toBe('One\ntwo');
    expect(node.querySelector('.status__note')!.textContent).toBe('Note\nmore');
    expect(node.querySelector('.features__text')!.textContent).toBe('Does this\nand that');
    expect(node.querySelector('pre code')!.textContent).toBe('first --flag\nsecond');
    expect(texts(node, '.prose p')).toEqual(['Para one, line one\nline two', 'Para two', 'Teams\nand people']);
  });
});

describe('projectView: status and featured', () => {
  it('shows the status badge, its note and the featured marker used on cards', () => {
    const node = viewOf(real, 'soup-cli');
    expect(node.querySelector('.badge[data-status="released"]')!.textContent).toBe('Available now');
    expect(node.querySelector('.status__note')!.textContent).toBe('Version 0.78.0');
    expect(node.querySelector('.badge--accent')!.textContent).toBe('Featured');
    expect(viewOf(real, 'soup-wall').textContent).not.toContain('Featured');
  });

  it('shows an unknown status as given', () => {
    const node = viewOf(stress, 'acme-status');
    expect(node.querySelector('.badge[data-status="other"]')!.textContent).toBe('sunset_2027');
  });

  it('also gives the status value exactly as the data holds it, in the details, for a known status and for any other', () => {
    const value = (status: unknown): string | undefined => {
      const row = [...page({ id: 'a', name: 'A', status }).querySelectorAll(`${DETAILS} .dl__row`)]
        .find((r) => r.querySelector('dt')!.textContent === 'Status');
      if (row) expect(row.querySelector('dd > [dir="auto"]')!.textContent).toBe(row.querySelector('dd')!.textContent);
      return row?.querySelector('dd')!.textContent ?? undefined;
    };
    for (const status of ['released', 'beta', 'in_development', 'archived', 'sunset_2027', 'RELEASED', '<b>x</b>']) {
      expect(value(status)).toBe(status);
    }
    expect(value('  beta  ')).toBe('beta');
    expect(value(0)).toBe('0');
    // The friendly words stay at the top of the page.
    expect(page({ id: 'a', name: 'A', status: 'in_development' }).querySelector('.project__head .badge')!.textContent).toBe('In development');
  });

  it('a project without a status has no status row', () => {
    for (const status of [undefined, null, '', '  ', []]) {
      expect(texts(page({ id: 'a', name: 'A', status }), `${DETAILS} dt`)).toEqual(['Project ID']);
    }
  });
});

describe('projectView: markup in data', () => {
  it('stays literal text', () => {
    const node = viewOf(stress, 'acme-html');
    expect(node.querySelectorAll('a[href^="javascript"]')).toHaveLength(0);
    expect(node.querySelector('script, img, b, i')).toBeNull();
    expect(node.querySelector('h1')!.textContent).toBe('<b>Not bold</b> & <i>not italic</i>');
    expect(node.textContent).toContain('<img src=x onerror="document.title=\'XSS\'">');
    expect(node.textContent).toContain('<script>document.title=\'XSS\'</script>');
  });

  it('shows a link that is not safe to follow as its label, kind and address, without an anchor', () => {
    const links = viewOf(stress, 'acme-html').querySelector('.link-list')!;
    expect(links.querySelector('a')).toBeNull();
    expect(texts(links, 'li')).toEqual(['javascript link Website javascript:document.title=\'XSS\'']);
  });
});

describe('projectView: links', () => {
  it('shows a kind the brief does not list exactly as the data gives it, and a link without a kind as a plain link', () => {
    const links = [
      { kind: 'changelog', label: 'What changed', url: 'https://a.example/changes' },
      { kind: '  Release Notes ', label: 'Notes', url: 'https://a.example/notes' },
      { kind: '<b>kind</b>', label: 'Markup', url: 'https://a.example/markup' },
      { kind: 'DOCS', label: 'Manual', url: 'https://a.example/manual' },
      { label: 'Kindless', url: 'https://a.example/plain' },
      { kind: ' ', label: 'Blank kind', url: 'https://a.example/blank' },
    ];
    const list = page({ id: 'a', name: 'A', links }).querySelector('.link-list')!;
    expect(texts(list, '.link-icon__kind')).toEqual(['changelog', 'Release Notes', '<b>kind</b>', 'Docs', 'Link', 'Link']);
    for (const kind of list.querySelectorAll('.link-icon__kind')) {
      expect(kind.getAttribute('dir')).toBe('auto');
      expect(kind.children).toHaveLength(0);
    }
  });

  it('shows each link with its kind word and written-out address', () => {
    const p = byId(real, 'soup-cli');
    const list = viewOf(real, 'soup-cli').querySelector('.link-list')!;
    expect(texts(list, 'li')).toEqual(p.links.map((l) => `${l.label} ${l.kindLabel} ${l.address}`));
    expect(texts(list, 'li')[0]).toBe('Get started Website https://trysoup.dev/docs/getting-started');
    for (const a of list.querySelectorAll('a')) expect(a.getAttribute('rel')).toBe('noopener noreferrer');
    expect(list.querySelectorAll('a')).toHaveLength(p.links.length);
  });
});

describe('projectView: image', () => {
  const imageOf = (image: string): HTMLElement => page({ id: 'a', name: 'Alpha', image });
  /** The value cell of the `Image` row of the details list. */
  const imageCell = (node: HTMLElement): HTMLElement => {
    const row = [...node.querySelectorAll(`${DETAILS} .dl__row`)].find((r) => r.querySelector('dt')!.textContent === 'Image');
    if (!row) throw new Error('no Image row');
    return row.querySelector('dd')!;
  };

  it('a file of the site is a picture in the head, named after the project, with no caption', () => {
    const node = imageOf(' ./images/a.png ');
    const img = node.querySelector('.project__head > figure > img')!;
    expect(img.getAttribute('src')).toBe('http://127.0.0.1:8000/images/a.png');
    expect(img.getAttribute('decoding')).toBe('async');
    expect(img.getAttribute('alt')).toBe('Project image: Alpha');
    expect(node.querySelector('figcaption')).toBeNull();
    expect(node.querySelector('figure')!.textContent).toBe('');
  });

  it('the image at the top of the page is not loaded lazily', () => {
    expect(imageOf('images/a.png').querySelector('img')!.hasAttribute('loading')).toBe(false);
  });

  it('the value as given is a row of the details, between the date and the id', () => {
    const node = page({ id: 'a', name: 'Alpha', image: ' ./images/a.png ', category: 'Tool', updated: '2026-01-01' });
    expect(texts(node, `${DETAILS} dt`)).toEqual(['Category', 'Last updated', 'Image', 'Project ID']);
    const cell = imageCell(node);
    expect(cell.textContent).toBe('./images/a.png');
    expect(cell.querySelector('a')).toBeNull();
    expect(cell.querySelector('[dir="auto"]')!.textContent).toBe('./images/a.png');
  });

  it('when the image fails to load the figure goes away and the value is still in the details', () => {
    const node = imageOf('images/missing.png');
    node.querySelector('img')!.dispatchEvent(new Event('error'));
    expect(node.querySelector('figure, figcaption, img')).toBeNull();
    expect(node.querySelector('.project__head')!.textContent).toBe('AlphaStatus unknown');
    expect(imageCell(node).textContent).toBe('images/missing.png');
    expect(node.textContent).toBe('All projectsAlphaStatus unknownDetailsImageimages/missing.pngProject IDa');
  });

  it('a failed image leaves no empty element behind, beside a summary or without one', () => {
    for (const node of [imageOf('images/missing.png'), viewOf(stress, 'acme-img')]) {
      node.querySelector('img')!.dispatchEvent(new Event('error'));
      // A box holds text, or a drawing (the cover): only one with neither is empty.
      for (const el of node.querySelectorAll('header, div, p, span, figure, dl, dd')) {
        if (el.querySelector('svg') !== null) continue;
        expect(el.textContent!.trim(), el.outerHTML.slice(0, 80)).not.toBe('');
      }
    }
    expect(imageCell(viewOf(stress, 'acme-img')).textContent).toBe('images/does-not-exist.png');
  });

  it('an image on another site is never loaded: the details give its address as written and a link to open it', () => {
    const node = imageOf('https://cdn.example.com/shot.png');
    expect(node.querySelector('img, figure')).toBeNull();
    expect(node.querySelector('.project__head')!.textContent).toBe('AlphaStatus unknown');
    expect(node.querySelector('.project__head a')).toBeNull();
    const cell = imageCell(node);
    expect(cell.textContent).toBe('https://cdn.example.com/shot.png Open image');
    const a = cell.querySelector('a')!;
    expect(a.textContent).toBe('Open image');
    expect(a.getAttribute('href')).toBe('https://cdn.example.com/shot.png');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');

    const loose = imageCell(imageOf('//cdn.example.com/shot.png'));
    expect(loose.textContent).toBe('//cdn.example.com/shot.png Open image');
    expect(loose.querySelector('a')!.getAttribute('href')).toBe('http://cdn.example.com/shot.png');
  });

  it('anything else is only its text, in the details', () => {
    const node = imageOf('javascript:alert(1)');
    expect(node.querySelector('img, figure, a[href^="javascript"]')).toBeNull();
    expect(node.querySelector('.project__head')!.textContent).toBe('AlphaStatus unknown');
    const cell = imageCell(node);
    expect(cell.textContent).toBe('javascript:alert(1)');
    expect(cell.querySelector('a')).toBeNull();
  });

  it('a project whose only detail is its image still has a details section', () => {
    const s = load({ company: { name: 'Co' }, projects: [{ name: 'No id', image: 'ftp://files.example/a.png' }] });
    const node = projectView(s, s.projects[0]!).node;
    expect(headings(node)).toEqual(['Details']);
    expect(texts(node, `${DETAILS} dt`)).toEqual(['Image']);
    expect(imageCell(node).textContent).toBe('ftp://files.example/a.png');
  });
});

describe('projectView: details', () => {
  it('lists category, tags, license, date and id under their labels', () => {
    const rows = [...viewOf(real, 'soup-cli').querySelectorAll(`${DETAILS} .dl__row`)];
    expect(rows.map((row) => row.querySelector('dt')!.textContent)).toEqual(
      ['Category', 'Tags', 'License', 'Last updated', 'Status', 'Project ID']);
    expect(rows.map((row) => row.querySelector('dd')!.textContent)).toEqual(
      ['Developer tool', 'Fine-tuningLoRACLIApple Silicon', 'Apache-2.0', '2026-11-20', 'released', 'soup-cli']);
    expect(texts(rows[1]!, 'li')).toEqual(['Fine-tuning', 'LoRA', 'CLI', 'Apple Silicon']);
  });

  it('marks up the date as given, machine-readable only when it is a real date', () => {
    const time = (updated: unknown): HTMLElement => page({ id: 'a', name: 'A', updated }).querySelector('time')!;
    expect(time('2026-11-20').getAttribute('datetime')).toBe('2026-11-20');
    expect(time('2026-11-20').textContent).toBe('2026-11-20');
    for (const loose of ['last spring', '2026-02-31', '2026-13-01', '20.11.2026', '2026-11-20T10:00:00Z', 2026]) {
      const el = time(loose);
      expect(el.textContent).toBe(String(loose));
      expect(el.hasAttribute('datetime')).toBe(false);
    }
  });
});

describe('projectView: related projects', () => {
  it('links to the parent it is part of', () => {
    const node = viewOf(stress, 'acme-child');
    const parent = byId(stress, 'acme-01');
    const row = [...node.querySelectorAll('.dl__row')].find((r) => r.querySelector('dt')!.textContent === 'Part of')!;
    const link = row.querySelector('a')!;
    expect(link.getAttribute('href')).toBe(projectHref(parent.id));
    expect(link.textContent).toBe(parent.name);
  });

  const detail = (node: HTMLElement, label: string): Element | undefined =>
    [...node.querySelectorAll(`${DETAILS} .dl__row`)].find((r) => r.querySelector('dt')!.textContent === label);

  it('shows the parent as the data names it in Details, whether or not a project has that id', () => {
    const child = viewOf(stress, 'acme-child');
    expect(detail(child, 'Parent project')!.querySelector('dd')!.textContent).toBe('acme-01');
    expect(detail(child, 'Parent project')!.querySelector('dd > span')!.getAttribute('dir')).toBe('auto');
    expect(detail(child, 'Parent project')!.querySelector('a')).toBeNull();
    expect(texts(child, `${DETAILS} dt`)).toEqual(['Status', 'Parent project', 'Project ID']);

    const orphan = viewOf(stress, 'acme-orphan');
    expect(detail(orphan, 'Parent project')!.querySelector('dd')!.textContent).toBe('no-such-project');

    expect(detail(viewOf(stress, 'acme-01'), 'Parent project')).toBeUndefined();
    expect(detail(viewOf(stress, 'acme-nulls'), 'Parent project')).toBeUndefined();
  });

  it('a parent that is no project of the set is only in Details: no related projects, no link', () => {
    const node = viewOf(stress, 'acme-orphan');
    expect(headings(node)).toEqual(['Details']);
    expect(node.textContent).not.toContain('Part of');
    expect(node.querySelector('.related')).toBeNull();
    expect(node.querySelector(`a[href="${projectHref('no-such-project')}"]`)).toBeNull();

    const s = load({ company: { name: 'Co' }, projects: [{ id: 'self', name: 'Self', parent: 'self' }] });
    const self = projectView(s, s.projects[0]!).node;
    expect(detail(self, 'Parent project')!.querySelector('dd')!.textContent).toBe('self');
    expect(self.querySelector('.related')).toBeNull();
  });

  it('links to every project it includes, and names one without a page in plain text', () => {
    const node = viewOf(stress, 'acme-01');
    const row = [...node.querySelectorAll('.dl__row')].find((r) => r.querySelector('dt')!.textContent === 'Includes')!;
    const child = byId(stress, 'acme-child');
    expect(row.querySelector(`a[href="${projectHref(child.id)}"]`)!.textContent).toBe(child.name);

    const s = load({ company: { name: 'Co' }, projects: [
      { id: 'top', name: 'Top' }, { id: 'kid', name: 'Kid', parent: 'top' }, { id: 'kid', name: 'Twin', parent: 'top' },
    ] });
    const related = projectView(s, s.projects[0]!).node.querySelector('.related')!;
    expect(texts(related, '.related__name')).toEqual(['Kid', 'Twin']);
    expect(texts(related, 'a')).toEqual(['Kid']);
  });
});

describe('highlights', () => {
  it('is undefined when there is nothing to show', () => {
    expect(highlights([])).toBeUndefined();
    expect(highlights([{}])).toBeUndefined();
  });

  it('lists each figure with its label, and copes with either one missing', () => {
    const list = highlights([{ value: '23', label: 'methods' }, { value: '181' }, { label: 'templates' }, {}])!;
    expect(list.tagName).toBe('UL');
    expect(texts(list, 'li')).toEqual(['23 methods', '181', 'templates']);
    expect(list.querySelectorAll('.highlights__value')).toHaveLength(2);
    expect(list.querySelectorAll('.highlights__label')).toHaveLength(2);
  });

  it('sets every figure at one size, chosen by the longest of them', () => {
    const scale = (...values: string[]): string | undefined => highlights(values.map((value) => ({ value })))!.dataset.scale;
    expect(scale('23', '181')).toBe('l');
    expect(scale('23', 'Up to 10 times')).toBe('m');
    expect(scale('23', 'w'.repeat(40))).toBe('s');
  });
});

describe('features', () => {
  it('is undefined when there is nothing to show', () => {
    expect(features([])).toBeUndefined();
    expect(features([{}])).toBeUndefined();
  });

  it('lists each feature as a title and a text, and copes with either one missing', () => {
    const list = features([{ title: 'Teach', text: 'Train a model.' }, { title: 'Only a title' }, { text: 'Only a text.' }, {}])!;
    expect(list.tagName).toBe('UL');
    expect(list.querySelectorAll('li')).toHaveLength(3);
    expect(texts(list, 'h3')).toEqual(['Teach', 'Only a title']);
    expect(texts(list, 'p')).toEqual(['Train a model.', 'Only a text.']);
  });
});

describe('installBlock', () => {
  const COMMAND = 'pip install "soup-cli[train]"';
  const setClipboard = (value: unknown): void => {
    Object.defineProperty(navigator, 'clipboard', { value, configurable: true });
  };
  const parts = (block: HTMLElement) => ({
    button: block.querySelector<HTMLButtonElement>('button')!,
    status: block.querySelector<HTMLElement>('[aria-live="polite"]')!,
    code: block.querySelector('pre > code')!,
  });
  const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

  afterEach(() => {
    setClipboard(undefined);
    window.getSelection()?.removeAllRanges();
  });

  it('shows the command whole, in a block that is not a stop for the Tab key, with a Copy button', () => {
    const block = installBlock(COMMAND);
    const { button, status, code } = parts(block);
    expect(code.textContent).toBe(COMMAND);
    expect(block.querySelector('pre')!.hasAttribute('tabindex')).toBe(false);
    expect(button.textContent).toBe('Copy');
    expect(button.getAttribute('type')).toBe('button');
    expect(status.textContent).toBe('');
  });

  it('without a clipboard, Copy does not throw: it selects the command and says how to copy it', () => {
    setClipboard(undefined);
    const block = installBlock(COMMAND);
    document.body.replaceChildren(block);
    const { button, status } = parts(block);
    expect(() => button.click()).not.toThrow();
    expect(status.textContent).toBe('Press Ctrl+C or ⌘C to copy');
    expect(window.getSelection()!.toString()).toBe(COMMAND);
  });

  it('copies a command of several lines and odd spacing exactly as the data gives it', async () => {
    const command = 'first --flag  "two  spaces"\n\tsecond \\\n  third';
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });
    const block = installBlock(command);
    document.body.replaceChildren(block);
    expect(block.querySelector('pre code')!.textContent).toBe(command);
    parts(block).button.click();
    await settle();
    expect(writeText).toHaveBeenCalledWith(command);
  });

  it('copies the command and says so', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });
    const block = installBlock(COMMAND);
    document.body.replaceChildren(block);
    const { button, status } = parts(block);
    button.click();
    await settle();
    expect(writeText).toHaveBeenCalledWith(COMMAND);
    expect(status.textContent).toBe('Copied');
  });

  it('when the browser refuses, falls back to selecting the command', async () => {
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denied')) });
    const block = installBlock(COMMAND);
    document.body.replaceChildren(block);
    const { button, status } = parts(block);
    button.click();
    await settle();
    expect(status.textContent).toBe('Press Ctrl+C or ⌘C to copy');
    expect(window.getSelection()!.toString()).toBe(COMMAND);
  });

  it('"Copied" clears 4 seconds after the last press, not after an earlier one', async () => {
    vi.useFakeTimers();
    try {
      setClipboard({ writeText: vi.fn().mockResolvedValue(undefined) });
      const block = installBlock(COMMAND);
      document.body.replaceChildren(block);
      const { button, status } = parts(block);

      button.click();
      await vi.advanceTimersByTimeAsync(3999);
      expect(status.textContent).toBe('Copied');
      await vi.advanceTimersByTimeAsync(1);
      expect(status.textContent).toBe('');

      button.click();
      await vi.advanceTimersByTimeAsync(3000);
      button.click();
      await vi.advanceTimersByTimeAsync(3000);
      expect(status.textContent).toBe('Copied');
      await vi.advanceTimersByTimeAsync(999);
      expect(status.textContent).toBe('Copied');
      await vi.advanceTimersByTimeAsync(1);
      expect(status.textContent).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });

  it('a "Copied" timer never clears the advice to copy by hand', async () => {
    vi.useFakeTimers();
    try {
      setClipboard({ writeText: vi.fn().mockResolvedValue(undefined) });
      const block = installBlock(COMMAND);
      document.body.replaceChildren(block);
      const { button, status } = parts(block);
      button.click();
      await vi.advanceTimersByTimeAsync(1000);
      setClipboard(undefined);
      button.click();
      await vi.advanceTimersByTimeAsync(10000);
      expect(status.textContent).toBe('Press Ctrl+C or ⌘C to copy');
    } finally {
      vi.useRealTimers();
    }
  });

  it('when the clipboard throws outright, still does not throw', () => {
    setClipboard({ writeText: () => { throw new Error('broken'); } });
    const block = installBlock(COMMAND);
    document.body.replaceChildren(block);
    const { button, status } = parts(block);
    expect(() => button.click()).not.toThrow();
    expect(status.textContent).toBe('Press Ctrl+C or ⌘C to copy');
  });

  it('the page of a project with an install command holds this block', () => {
    const node = projectView(real, byId(real, 'soup-cli')).node;
    expect(node.querySelector('pre > code')!.textContent).toBe(COMMAND);
    expect(node.querySelectorAll('button')).toHaveLength(1);
  });
});
