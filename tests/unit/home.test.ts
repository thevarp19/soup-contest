import { beforeEach, describe, expect, it, vi } from 'vitest';
import { linkList } from '../../src/components/link-list';
import { projectCard } from '../../src/components/project-card';
import { appShell } from '../../src/components/shell';
import { normalizeSite } from '../../src/data/normalize';
import type { Project, SafeLink, Site } from '../../src/data/types';
import { projectHref } from '../../src/router';
import { homeView } from '../../src/views/home';
import realRaw from '../../public/site.json?raw';
import stressRaw from '../fixtures/site.stress.json?raw';

const BASE = 'http://127.0.0.1:8000/site.json';
const load = (raw: unknown): Site => normalizeSite(raw, BASE);
const site = (company: Record<string, unknown>, projects: unknown[] = []): Site => load({ company, projects });

const real = load(JSON.parse(realRaw));
const stress = load(JSON.parse(stressRaw));

const byId = (s: Site, id: string): Project => {
  const p = s.projects.find((x) => x.id === id);
  if (!p) throw new Error(`missing ${id}`);
  return p;
};
const cardOf = (root: HTMLElement, p: Project): HTMLElement =>
  root.querySelector<HTMLElement>(`article[data-project-key="${p.key}"]`)!;
const texts = (root: ParentNode, selector: string): (string | null)[] =>
  [...root.querySelectorAll(selector)].map((el) => el.textContent);

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

describe.each([['real', real], ['stress', stress]])('homeView with the %s data', (_name, s) => {
  const { node, title } = homeView(s);

  it('shows the company name, as the h1 and as the title', () => {
    const h1 = node.querySelectorAll('h1');
    expect(h1).toHaveLength(1);
    expect(h1[0]!.textContent).toBe(s.company.name);
    expect(h1[0]!.tabIndex).toBe(-1);
    expect(title).toBe(s.company.name);
  });

  it('shows the name of every project, one card each', () => {
    for (const p of s.projects) expect(node.textContent).toContain(p.name);
    expect(node.querySelectorAll('article[data-project-key]')).toHaveLength(s.projects.length);
  });

  it('never prints null or undefined', () => {
    expect(node.textContent).not.toMatch(/\bnull\b|\bundefined\b/);
  });

  it('has no element that is empty of both text and media, but for a live region while it is idle', () => {
    for (const el of node.querySelectorAll('section, article, ul, li, p, dl, div, span, a, button, h2, h3')) {
      // A live region is the one element that may be empty, and only while it has nothing to say.
      if (el.matches('[aria-live]')) {
        expect(el.textContent).toBe('');
        continue;
      }
      const filled = el.textContent!.trim() !== '' || el.querySelector('img, svg') !== null;
      expect(filled, el.outerHTML.slice(0, 120)).toBe(true);
    }
  });

  it('only links to its own pages and to http, https and mailto addresses', () => {
    expect(node.querySelectorAll('a[href^="javascript"]')).toHaveLength(0);
    for (const a of node.querySelectorAll('a')) {
      expect(a.getAttribute('href')).toMatch(/^(#\/|https?:|mailto:)/);
    }
  });

  it('has one section per status group, in order, with its heading and count', () => {
    const sections = [...node.querySelectorAll<HTMLElement>('#projects section[data-group]')];
    expect(sections.map((el) => el.dataset.group)).toEqual(s.groups.map((g) => g.key));
    sections.forEach((el, i) => {
      const group = s.groups[i]!;
      expect(el.querySelector('h2')!.textContent).toBe(group.heading);
      const n = group.projects.length;
      expect(el.querySelector('.section__note')!.textContent).toBe(n === 1 ? '1 project' : `${n} projects`);
      expect(texts(el, 'article h3')).toEqual(group.projects.map((p) => p.name));
    });
  });

  it('names each group section, and the about section, by its heading', () => {
    const named = [...node.querySelectorAll('section[data-group], #about')];
    const ids = named.map((el) => el.getAttribute('aria-labelledby')!);
    expect(new Set(ids).size).toBe(named.length);
    named.forEach((el, i) => expect(el.querySelector('h2')!.id).toBe(ids[i]));
  });

  it('puts the tagline, the first about paragraph and the status summary in the hero', () => {
    const hero = node.querySelector('.hero')!;
    expect(hero.textContent).toContain(s.company.tagline!);
    expect(hero.textContent).toContain(s.company.about[0]!);
    expect(hero.querySelectorAll('button')).toHaveLength(s.groups.length);
  });

  it('shows every about paragraph, the email and the company links in the about section', () => {
    const about = node.querySelector('#about')!;
    expect(texts(about, '.prose p')).toEqual(s.company.about);
    expect(about.querySelector(`a[href="mailto:${s.company.email!.text}"]`)!.textContent).toBe(s.company.email!.text);
    for (const link of s.company.links) {
      expect(about.querySelector(`a[href="${link.href}"]`)!.textContent).toBe(link.label);
    }
  });
});

describe('homeView with awkward data', () => {
  it('shows markup in data as literal text', () => {
    const { node } = homeView(stress);
    const card = cardOf(node, byId(stress, 'acme-html'));
    expect(card.textContent).toContain('<b>Not bold</b>');
    expect(card.textContent).toContain('<script>document.title=\'XSS\'</script>');
    expect(node.querySelector('b, i, script, img')).toBeNull();
  });

  it('shows "No projects yet." when there are no projects', () => {
    const { node } = homeView(site({ name: 'X', tagline: 'We make things.' }));
    expect(node.textContent).toContain('No projects yet.');
    expect(node.querySelector('article, [data-group], .hero button')).toBeNull();
  });

  it('with only a company name renders the name and nothing that needs more data', () => {
    const { node, title } = homeView(site({ name: 'X' }));
    expect(title).toBe('X');
    expect(node.querySelector('h1')!.textContent).toBe('X');
    expect(node.querySelector('#about, .hero__statement, .lead, .hero button')).toBeNull();
    expect(node.textContent).toBe('XNo projects yet.');
  });

  it('about with only an unusable email shows it as text, with no link', () => {
    const about = homeView(site({ name: 'X', contact: { email: 'not an address' } })).node.querySelector('#about')!;
    expect(about.textContent).toContain('not an address');
    expect(about.querySelector('a, .prose')).toBeNull();
  });

  it('scales the hero statement down as the name and tagline get longer', () => {
    const scale = (name: string, tagline?: string): string | undefined =>
      homeView(site({ name, tagline })).node.querySelector<HTMLElement>('.hero__intro')!.dataset.scale;
    expect(scale('Acme', 'Short and clear.')).toBe('l');
    expect(scale('Acme')).toBe('l');
    expect(scale('Acme', 'w'.repeat(120))).toBe('m');
    expect(scale('Acme', 'w'.repeat(200))).toBe('s');
    expect(scale('W'.repeat(60), 'Short and clear.')).toBe('s');
  });
});

describe('home sections and header controls', () => {
  const navLabels = (s: Site): (string | null)[] => texts(appShell(s).root, '.site-nav button');

  it.each([
    ['both', site({ name: 'A', about: 'We make things.' }, [{ id: 'p1', name: 'P1' }])],
    ['projects only', site({ name: 'A' }, [{ id: 'p1', name: 'P1' }])],
    ['about from an email only', site({ name: 'A', contact: { email: 'hello@acme.example' } })],
    ['about from links only', site({ name: 'A', links: [{ label: 'Code', url: 'https://example.com' }] })],
    ['neither', site({ name: 'A', tagline: 'We make things.' })],
    ['real data', real],
    ['stress data', stress],
  ])('a header control exists exactly when its section does: %s', (_name, s) => {
    const { node } = homeView(s);
    const labels = navLabels(s);
    expect(node.querySelectorAll('#projects')).toHaveLength(labels.includes('Projects') ? 1 : 0);
    expect(node.querySelectorAll('#about')).toHaveLength(labels.includes('About') ? 1 : 0);
  });
});

describe('status summary', () => {
  const s = site({ name: 'A' }, [
    { id: 'a', name: 'A', status: 'released' },
    { id: 'b', name: 'B', status: 'released' },
    { id: 'c', name: 'C', status: 'archived' },
    { id: 'd', name: 'D', status: 'sunset_2027' },
    { id: 'e', name: 'E', status: 'beta' },
    { id: 'f', name: 'F', status: 'in_development' },
  ]);

  it('counts the projects of each status that has any, in plain words', () => {
    const hero = homeView(s).node.querySelector('.hero')!;
    expect(hero.querySelector('.hero__total')!.textContent).toBe('6 projects');
    expect(texts(hero, 'button')).toEqual(
      ['2 available now', '1 in beta', '1 in development', '1 archived', '1 sunset_2027']);
    const one = homeView(site({ name: 'A' }, [{ id: 'a', name: 'A', status: 'beta' }])).node;
    expect(one.querySelector('.hero__total')!.textContent).toBe('1 project');
    expect(texts(one, '.hero button')).toEqual(['1 in beta']);
  });

  it('each count scrolls to its group and moves focus there, without touching the hash', () => {
    const { node } = homeView(s);
    document.body.replaceChildren(node);
    const hashBefore = window.location.hash;
    const buttons = [...node.querySelectorAll<HTMLButtonElement>('.hero button')];
    buttons.forEach((button, i) => {
      expect(button.getAttribute('type')).toBe('button');
      const scroll = vi.fn();
      Element.prototype.scrollIntoView = scroll;
      button.click();
      const group = node.querySelector<HTMLElement>(`[data-group="${s.groups[i]!.key}"]`)!;
      expect(scroll.mock.contexts[0]).toBe(group);
      expect(document.activeElement).toBe(group);
    });
    expect(window.location.hash).toBe(hashBefore);
  });
});

describe('projectCard', () => {
  it('real featured card: every part, in reading order', () => {
    const p = byId(real, 'soup-cli');
    const card = projectCard(p);
    expect(card.tagName).toBe('ARTICLE');
    expect({ ...card.dataset }).toEqual({ projectKey: p.key, status: 'released' });
    expect(card.className).toBe('card card--featured card--link');
    const title = card.querySelector('h3 a')!;
    expect(title.textContent).toBe('Soup CLI');
    expect(title.getAttribute('href')).toBe(projectHref('soup-cli'));
    const order = [p.name, 'Available now', p.status.note!, p.tagline!, p.summary!, 'For:', p.audience!, p.category!, 'Details'];
    const at = order.map((part) => card.textContent!.indexOf(part));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(card.textContent).toContain('Featured');
    const details = [...card.querySelectorAll('a')].find((a) => a.textContent === 'Details')!;
    expect(details.getAttribute('href')).toBe(projectHref('soup-cli'));
    expect(details.getAttribute('aria-label')).toBe('Details: Soup CLI');
  });

  it('the title takes its direction from the name, with a link in it or without', () => {
    const s = site({ name: 'A' }, [{ id: 'rtl', name: 'مشروع الرياح' }, { name: 'مشروع بلا صفحة' }]);
    const [linked, plain] = s.projects.map((p) => projectCard(p).querySelector('h3')!);
    expect(linked!.getAttribute('dir')).toBe('auto');
    // A link with a direction of its own would be skipped when the direction of the heading is worked out.
    expect(linked!.querySelector('a')!.hasAttribute('dir')).toBe(false);
    expect(plain!.getAttribute('dir')).toBe('auto');
    expect(plain!.children).toHaveLength(0);
  });

  it('a plain card is not featured', () => {
    const card = projectCard(byId(real, 'soup-wall'));
    expect(card.className).toBe('card card--link');
    expect(card.textContent).not.toContain('Featured');
  });

  it('links to the parent when it resolves, and says nothing about one that does not', () => {
    const child = projectCard(byId(stress, 'acme-child'));
    const parent = byId(stress, 'acme-01');
    const link = child.querySelector(`a[href="${projectHref(parent.id)}"]`)!;
    expect(link.textContent).toBe(parent.name);
    expect(link.parentElement!.textContent).toBe(`Part of ${parent.name}`);
    const orphan = projectCard(byId(stress, 'acme-orphan'));
    expect(orphan.textContent).not.toContain('Part of');
    expect(orphan.textContent).not.toContain('no-such-project');
  });

  it('a project with only id, name and status is a name, a badge and a way in', () => {
    const card = projectCard(byId(stress, 'acme-bare'));
    // The first letter of the name is the project's mark (emblem.ts), drawn before it.
    expect(card.textContent).toBe('BBareAvailable nowDetails');
    expect(card.querySelector('.chip, .card__body')).toBeNull();
  });

  it('an unknown status is shown as given', () => {
    const card = projectCard(byId(stress, 'acme-status'));
    expect(card.querySelector('.badge')!.textContent).toBe('sunset_2027');
  });

  it('data-status is the kind of status wherever it stands: on a card as on its badge, its group and its count', () => {
    const { node } = homeView(stress);
    const marked = [...node.querySelectorAll<HTMLElement>('[data-status]')];
    expect(marked.length).toBeGreaterThan(stress.projects.length * 2);
    for (const el of marked) expect(['released', 'beta', 'in_development', 'archived', 'other']).toContain(el.dataset.status);
    expect(cardOf(node, byId(stress, 'acme-status')).dataset.status).toBe('other');
    expect(cardOf(node, byId(stress, 'acme-02')).dataset.status).toBe('in_development');
  });

  it('a project without a page of its own has no link at all', () => {
    const s = site({ name: 'A' }, [{ id: 'same', name: 'First' }, { id: 'same', name: 'Second' }, { name: 'No id' }]);
    expect(projectCard(s.projects[0]!).querySelectorAll('a')).toHaveLength(2);
    for (const p of s.projects.slice(1)) {
      const card = projectCard(p);
      expect(card.className).toBe('card');
      expect(card.querySelector('a')).toBeNull();
      expect(card.querySelector('h3')!.textContent).toBe(p.name);
      expect(card.textContent).not.toContain('Details');
    }
  });
});

describe('projectCard: a press anywhere on the card', () => {
  const press = (target: Element, init: MouseEventInit = {}): MouseEvent => {
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init });
    target.dispatchEvent(event);
    return event;
  };
  const mount = (p: Project): HTMLElement => {
    const card = projectCard(p);
    document.body.replaceChildren(card);
    return card;
  };

  beforeEach(() => {
    window.location.hash = '#/';
    window.getSelection()?.removeAllRanges();
  });

  it('on its text or its empty space opens the project', () => {
    const p = byId(real, 'soup-cli');
    const card = mount(p);
    press(card.querySelector('.card__summary')!);
    expect(window.location.hash).toBe(projectHref(p.id));

    window.location.hash = '#/';
    press(card);
    expect(window.location.hash).toBe(projectHref(p.id));

    window.location.hash = '#/';
    press(card.querySelector('.badge svg')!);
    expect(window.location.hash).toBe(projectHref(p.id));
  });

  it('on one of its links is left to the link: the card does not handle it too', () => {
    const child = byId(stress, 'acme-child');
    const card = mount(child);
    for (const link of card.querySelectorAll('a')) {
      window.location.hash = '#/';
      // jsdom does not follow links, so whatever the hash becomes here would be the card's doing.
      const event = press(link);
      expect(window.location.hash).toBe('#/');
      expect(event.defaultPrevented).toBe(false);
    }
    expect(card.querySelectorAll('a')).toHaveLength(3);
  });

  it('that ends a text selection does nothing', () => {
    const p = byId(real, 'soup-cli');
    const card = mount(p);
    const summary = card.querySelector('.card__summary')!;
    const range = document.createRange();
    range.selectNodeContents(summary);
    window.getSelection()!.addRange(range);
    press(summary);
    expect(window.location.hash).toBe('#/');

    window.getSelection()!.removeAllRanges();
    press(summary);
    expect(window.location.hash).toBe(projectHref(p.id));
  });

  it('with a modifier key or another mouse button does nothing', () => {
    const card = mount(byId(real, 'soup-cli'));
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
      press(card.querySelector('.card__summary')!, init);
      expect(window.location.hash).toBe('#/');
    }
  });

  it('does nothing on a card of a project without a page of its own', () => {
    const s = site({ name: 'A' }, [{ id: 'same', name: 'First' }, { id: 'same', name: 'Second', summary: 'Twin.' }, { name: 'No id' }]);
    for (const p of s.projects.slice(1)) {
      const card = mount(p);
      press(card);
      press(card.querySelector('h3')!);
      expect(window.location.hash).toBe('#/');
    }
  });

  it('opens a project whose id needs escaping by the same address as its title', () => {
    const s = site({ name: 'A' }, [{ id: 'a b/ç', name: 'Odd id' }]);
    const card = mount(s.projects[0]!);
    press(card);
    expect(window.location.hash).toBe(card.querySelector('h3 a')!.getAttribute('href'));
  });
});

describe('linkList', () => {
  const safe: SafeLink = { kind: 'docs', kindLabel: 'Docs', label: 'Guide', href: 'https://example.com/guide', address: 'https://example.com/guide' };
  const unsafe: SafeLink = { kind: 'site', kindLabel: 'Website', label: 'Bad', href: undefined, address: 'javascript:alert(1)' };

  it('is undefined when there are no links', () => {
    expect(linkList([])).toBeUndefined();
  });

  it('renders a safe link as an anchor with its label only', () => {
    const list = linkList([safe])!;
    expect(list.tagName).toBe('UL');
    const a = list.querySelector('li > a')!;
    expect(a.getAttribute('href')).toBe('https://example.com/guide');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
    expect(list.textContent).toBe('Guide');
  });

  it('renders a link that is not clickable as its label and address, with no anchor', () => {
    const list = linkList([unsafe, { kind: '', kindLabel: 'Link', label: 'No address', href: undefined, address: undefined }])!;
    expect(list.querySelector('a')).toBeNull();
    expect(texts(list, 'li')).toEqual(['Bad javascript:alert(1)', 'No address']);
  });

  it('with showAddress also shows the kind and the address of a safe link', () => {
    const list = linkList([safe, unsafe], { showAddress: true })!;
    expect(texts(list, 'li')).toEqual(['Guide Docs https://example.com/guide', 'Bad Website javascript:alert(1)']);
    expect(list.querySelectorAll('a')).toHaveLength(1);
  });

  it('does not repeat an address that is already the label', () => {
    const bare: SafeLink = { ...safe, label: safe.address! };
    expect(linkList([bare], { showAddress: true })!.textContent).toBe('https://example.com/guide Docs');
  });
});

describe('a part of the home page that cannot be built', () => {
  /** Makes reading `key` of `target` throw, as a defect in the code that builds from it would. */
  const breakField = (target: object, key: string): void => {
    Object.defineProperty(target, key, { get: () => { throw new Error('planted'); } });
  };
  const three = (): Site => site({ name: 'A' }, [
    { id: 'a', name: 'First', status: 'released', summary: 'One.' },
    { id: 'b', name: 'Second', status: 'released', status_note: 'v2', tagline: 'Two.', summary: 'Two, at length.' },
    { id: 'c', name: 'Third', status: 'beta', summary: 'Three.' },
  ]);

  it('a card that throws is replaced by the name and status of its project, with no link', () => {
    const s = three();
    breakField(s.projects[1]!, 'tagline');
    const card = projectCard(s.projects[1]!);
    expect(card.tagName).toBe('ARTICLE');
    expect(card.className).toBe('card');
    expect(card.dataset.projectKey).toBe('p1');
    expect(card.querySelector('h3')!.textContent).toBe('Second');
    expect(card.textContent).toBe('SecondAvailable nowv2');
    expect(card.querySelector('a')).toBeNull();
  });

  it('a card whose status cannot be shown either is the name alone', () => {
    const s = three();
    breakField(s.projects[1]!, 'tagline');
    breakField(s.projects[1]!.status, 'label');
    expect(projectCard(s.projects[1]!).textContent).toBe('Second');
  });

  it('one such card does not take the page down: every project is still on it', () => {
    const s = three();
    breakField(s.projects[1]!, 'tagline');
    const { node } = homeView(s);
    expect(texts(node, 'article[data-project-key] h3')).toEqual(['First', 'Second', 'Third']);
    expect(node.querySelector('h1')!.textContent).toBe('A');
    expect(cardOf(node, s.projects[0]!).textContent).toBe('FFirstAvailable nowOne.Details');
    expect(node.querySelectorAll('section[data-group]')).toHaveLength(2);
  });

  it('a group that throws still puts its cards on the page, and the other groups are whole', () => {
    const s = three();
    breakField(s.groups[0]!, 'heading');
    const { node } = homeView(s);
    expect(texts(node, 'article[data-project-key] h3')).toEqual(['First', 'Second', 'Third']);
    const sections = [...node.querySelectorAll<HTMLElement>('#projects > section')];
    expect(sections).toHaveLength(2);
    expect(texts(sections[0]!, 'h3')).toEqual(['First', 'Second']);
    expect(sections[0]!.querySelector('h2')).toBeNull();
    expect(sections[1]!.querySelector('h2')!.textContent).toBe('In beta — try it early');
    // Its count in the hero still leads to it.
    document.body.replaceChildren(node);
    node.querySelector<HTMLButtonElement>('.hero button')!.click();
    expect(document.activeElement).toBe(sections[0]);
  });
});
