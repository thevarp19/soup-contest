/*
 * What a page should show, and the checks that compare a page with it. The expectation comes from
 * the app's own model of the served data and, for "every field is shown", from the raw file.
 * Each check returns one line per defect; an empty list is a clean page.
 */
import { expect, type Page } from '@playwright/test';
import type { Project } from '../../src/data/types';
import { projectHref } from '../../src/router';
import { auditPage, readTexts } from './audit';
import { IGNORED_MARKER, type Dataset } from './datasets';
import { dataset, PUBLIC_WORDS, squash, type Gate } from './fixture';

type Expected = [what: string, text: string];

/**
 * True for text whose only white space is single spaces, single line breaks and the one empty line
 * between paragraphs: text a page can show character for character.
 */
const plain = (text: string): boolean => text === text.trim() && !/[^\S \n]| {2}| \n|\n |\n{3}/.test(text);

/**
 * Without the invisible marks that set the direction of text (U+202A–U+202E, U+2066–U+2069). They are in
 * the page as given, but Firefox leaves them out of `innerText`, so they are left out on both sides.
 */
const unbidi = (text: string): string => text.replace(/[\u202A-\u202E\u2066-\u2069]/g, '');

/**
 * The expected texts that `pageText` does not contain. Plain text must be there character for character,
 * line breaks included, the way a check that knows nothing of the page would look for it; text with
 * tabs, runs of spaces or spaces around a line break is compared with its white space squashed, as the
 * browser lays it out.
 * `joined` is for page text that was put together from separate pieces: there all white space is squashed.
 */
function missingFrom(shown: string, expected: Expected[], joined = false): string[] {
  const pageText = unbidi(shown);
  const squashed = squash(pageText);
  return expected
    .map(([what, text]): Expected => [what, unbidi(text)])
    .filter(([, text]) => !(plain(text) && !joined ? pageText.includes(text) : squashed.includes(squash(text))))
    .map(([what, text]) => `${what}: "${squash(text).slice(0, 70)}"`);
}

/** A value of the raw data as text: a non-blank string or a number. Anything else is not a value to show. */
function given(value: unknown): string | undefined {
  if (typeof value === 'number') return String(value);
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

function add(out: Expected[], what: string, value: unknown): void {
  const text = given(value);
  if (text !== undefined) out.push([what, text]);
}

const items = (value: unknown): Record<string, unknown>[] =>
  (Array.isArray(value) ? value : []).filter((item) => item !== null && typeof item === 'object' && !Array.isArray(item));

/** Every field of the raw company that holds a value. */
function companyFields(raw: any): Expected[] {
  const out: Expected[] = [];
  const company = raw?.company ?? {};
  for (const key of ['name', 'tagline', 'about']) add(out, `company.${key}`, company[key]);
  add(out, 'company.contact.email', company.contact?.email);
  items(company.links).forEach((link, i) => add(out, `company.links[${i}].label`, link.label));
  return out;
}

/** The kinds of link the brief lists; the page names these in interface words and shows any other kind as given. */
const LISTED_KINDS = ['site', 'docs', 'github', 'download', 'paper', 'video', 'community', 'social'];

/** Every field of a raw project that holds a value, straight from the file: the model is not asked. */
function projectFields(raw: any): Expected[] {
  const out: Expected[] = [];
  // The status is here as the file holds it ("in_development"); the words the page puts it in are checked against the model.
  for (const key of ['id', 'name', 'tagline', 'summary', 'description', 'audience', 'status', 'status_note', 'category', 'license', 'install', 'updated', 'parent']) {
    add(out, key, raw[key]);
  }
  if (typeof raw.image === 'string') add(out, 'image', raw.image);
  (Array.isArray(raw.tags) ? raw.tags : []).forEach((tag: unknown, i: number) => add(out, `tags[${i}]`, tag));
  items(raw.links).forEach((link, i) => {
    add(out, `links[${i}].label`, link.label);
    add(out, `links[${i}].url`, link.url);
    // A kind is shown with its link, so only a link that has something to show has one to check.
    const isLink = given(link.label) !== undefined || given(link.url) !== undefined;
    if (isLink && !LISTED_KINDS.includes(String(link.kind).trim().toLowerCase())) add(out, `links[${i}].kind`, link.kind);
  });
  items(raw.highlights).forEach((highlight, i) => {
    add(out, `highlights[${i}].value`, highlight.value);
    add(out, `highlights[${i}].label`, highlight.label);
  });
  items(raw.features).forEach((feature, i) => {
    add(out, `features[${i}].title`, feature.title);
    add(out, `features[${i}].text`, feature.text);
  });
  return out;
}

/** Texts of the public data that the served data set does not hold itself. */
function publicLeftovers(served: Dataset): string[] {
  const strings = (value: unknown, key = ''): string[] => {
    // Words of the format (a status, a link kind) are shown through interface words, not as text.
    if (['kind', 'status', 'id', 'parent', 'updated'].includes(key)) return [];
    if (typeof value === 'string') return value.split(/\n\s*\n/).map(squash);
    if (Array.isArray(value)) return value.flatMap((item) => strings(item, key));
    if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => strings(v, k));
    return [];
  };
  const own = squash(JSON.stringify(served.data));
  return [...new Set(strings(dataset('public').data))].filter((text) => text.length >= 4 && !own.includes(text));
}

/** What the layout, text and markup checks of audit.ts find on the page as it is now. */
export const layoutDefects = (page: Page): Promise<string[]> => page.evaluate(auditPage, { ignoredMarker: IGNORED_MARKER });

/**
 * Gate check 2 and the home page requirements: the company, every project, nothing of the public data.
 * Returns one line per defect.
 */
export async function homeDefects(page: Page, { site, dataset: served }: Gate): Promise<string[]> {
  const texts = await page.evaluate(readTexts);
  const expected: Expected[] = [
    ['company name', site.company.name],
    ...site.projects.map((p): Expected => [`name of project ${p.key}`, p.name]),
    ...companyFields(served.data),
  ];
  const defects = [
    ...missingFrom(texts.body, expected).map((line) => `not in the text: ${line}`),
    ...missingFrom(texts.drawnBody, expected, true).map((line) => `not drawn: ${line}`),
  ];

  // Every project has a card that is on the page without typing or clicking, and a link to its own page.
  const cards = await page.locator('article.card[data-project-key]').evaluateAll((list) => list.map((card) => ({
    key: card.getAttribute('data-project-key') ?? '',
    shown: card.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && card.getBoundingClientRect().height > 0,
    links: [...card.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')),
    // The ways into the project's own page: its title and "Details".
    own: card.querySelectorAll('.card__title a, a.card__more').length,
  })));
  const shown = cards.filter((card) => card.shown).map((card) => card.key);
  if (shown.length !== site.projects.length) defects.push(`${shown.length} cards on the page for ${site.projects.length} projects`);
  // The same count straight from the file, so that a model that drops an entry cannot hide it.
  const entries: unknown = served.data?.projects;
  if (Array.isArray(entries) && shown.length !== entries.length) {
    defects.push(`${shown.length} cards on the page for ${entries.length} entries in the file`);
  }
  for (const project of site.projects) {
    const card = cards.find((c) => c.key === project.key);
    if (!card?.shown) defects.push(`no card for project ${project.key} "${project.name.slice(0, 40)}"`);
    else if (project.routable && !card.links.includes(projectHref(project.id))) defects.push(`the card of ${project.id} has no link to its page`);
    // A project without a page (its id is repeated, missing, or cannot be written into an address) has no link to one.
    else if (!project.routable && card.own > 0) defects.push(`the card of project ${project.key} has a link, and the project has no page`);
  }

  if (served.name !== 'public') {
    const everything = `${texts.title}\n${texts.body}\n${await page.evaluate(() => document.documentElement.outerHTML)}`.toLowerCase();
    for (const word of PUBLIC_WORDS) {
      if (everything.includes(word.toLowerCase())) defects.push(`"${word}" from the public data is on the page`);
    }
    const text = squash(`${texts.title} ${texts.body}`);
    for (const left of publicLeftovers(served)) {
      if (text.includes(left)) defects.push(`text of the public data: "${left.slice(0, 70)}"`);
    }
  }
  return defects;
}

/**
 * Gate check 3 (name and summary) and the robustness check "every data field shown on the project page".
 * Returns one line per defect.
 */
export async function projectDefects(page: Page, { site, dataset: served, pictureOf }: Gate, project: Project): Promise<string[]> {
  const texts = await page.evaluate(readTexts);
  const fields: Expected[] = [['name', project.name]];
  if (project.summary !== undefined) fields.push(['summary', project.summary]);
  fields.push(...projectFields(served.data.projects[Number(project.key.slice(1))]));
  // A known status is shown in interface words, an unknown one as given; the model knows which.
  fields.push(['status, in words', project.status.label]);
  if (project.featured) fields.push(['featured', 'Featured']);
  // The kind of a link is a word of the format; the page shows a listed kind in interface words ("Docs") and any other as given.
  project.links.forEach((link, i) => fields.push([`kind of links[${i}]`, link.kindLabel]));
  // The parent is always shown as the data names it (a raw field, above). When it is a project of the set
  // it is also shown by its name with a link to its page, and so is every child.
  const { parent, children } = project;
  if (parent?.project) fields.push(['parent, by name', parent.project.name]);
  children.forEach((child) => fields.push(['child, by name', child.name]));
  const defects = [
    ...missingFrom(texts.main, fields).map((line) => `not in the text: ${line}`),
    ...missingFrom(texts.drawnMain, fields, true).map((line) => `not drawn: ${line}`),
  ];

  /*
   * The text checks above find "Link", the word for a link without a kind, in the heading "Links" too.
   * So each kind is also read from the element that holds it: one per link, in the order of the data.
   */
  const kinds = await page.locator('main .link-list .link-icon__kind').evaluateAll((list) => list.map((el) => (el as HTMLElement).innerText));
  project.links.forEach((link, i) => {
    if (kinds[i] === undefined) defects.push(`links[${i}] does not show its kind, "${squash(link.kindLabel).slice(0, 40)}"`);
    else if (squash(kinds[i]) !== squash(link.kindLabel)) defects.push(`links[${i}] shows its kind as "${squash(kinds[i]).slice(0, 40)}", not "${squash(link.kindLabel).slice(0, 40)}"`);
  });
  if (kinds.length > project.links.length) defects.push(`${kinds.length} kinds are shown for ${project.links.length} links`);

  const links = await page.locator('main a[href]').evaluateAll((list) => list.map((a) => a.getAttribute('href')));
  for (const other of [...(parent?.project ? [parent.project] : []), ...children]) {
    if (other.routable && !links.includes(projectHref(other.id))) defects.push(`no link to the related project ${other.id}`);
  }
  if (!squash(texts.title).includes(squash(project.name)) || !squash(texts.title).includes(squash(site.company.name))) {
    defects.push(`the title is "${texts.title.slice(0, 70)}"`);
  }

  // A picture that is a file next to site.json is shown; any other image value never becomes an <img>.
  const pictures = await page.locator('main img').evaluateAll((list) =>
    list.map((img) => ({ src: (img as HTMLImageElement).src, loaded: (img as HTMLImageElement).naturalWidth > 0 })));
  const file = pictureOf(project);
  if (file === undefined && pictures.length > 0) defects.push(`a picture that the data does not name as a file: ${pictures.map((p) => p.src).join(', ')}`);
  if (file !== undefined && (pictures.length !== 1 || pictures[0]!.src !== file || !pictures[0]!.loaded)) defects.push(`the picture ${file} is not shown`);
  return defects;
}

export async function expectHome(page: Page, gate: Gate, where: string): Promise<void> {
  expect.soft([...(await homeDefects(page, gate)), ...(await layoutDefects(page))], where).toEqual([]);
}

export async function expectProject(page: Page, gate: Gate, project: Project, where: string): Promise<void> {
  expect.soft([...(await projectDefects(page, gate, project)), ...(await layoutDefects(page))], where).toEqual([]);
}

export async function checkHome(page: Page, gate: Gate): Promise<void> {
  await gate.open(page);
  await expectHome(page, gate, 'home');
}

/** The ids of the raw file that are as the brief defines an id (a-z, 0-9 and "-", up to 40), each once: the model is not asked. */
export function wellFormedIds({ data }: Dataset): string[] {
  const entries: unknown[] = Array.isArray(data?.projects) ? data.projects : [];
  const ids = entries.map((entry) => (entry as { id?: unknown } | null)?.id)
    .filter((id): id is string => typeof id === 'string' && /^[a-z0-9-]{1,40}$/.test(id));
  return [...new Set(ids)];
}

/** Every project page, reached the way a visitor reaches it: from the home page, by the address of its card. */
export async function checkProjects(page: Page, gate: Gate): Promise<void> {
  await gate.open(page);
  const visited: string[] = [];
  for (const project of gate.site.byId.values()) {
    await gate.go(page, projectHref(project.id));
    await expectProject(page, gate, project, `#/projects/${project.id}`);
    visited.push(project.id);
  }
  expect.soft(wellFormedIds(gate.dataset).filter((id) => !visited.includes(id)), 'ids of the file that got no page').toEqual([]);
  // An address of no project, then back: the home page is whole again.
  await gate.go(page, '#/projects/zz-no-such-project');
  expect.soft(await layoutDefects(page), 'the address of no project').toEqual([]);
  await gate.go(page, '#/');
  await expectHome(page, gate, 'home, after the project pages');
}
