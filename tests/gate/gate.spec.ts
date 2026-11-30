/*
 * A replay of the contest's automatic gate (brief, section 4.1) and of its automatic robustness
 * checks (section 4.2), against the built `dist/` served the way the jury serves it:
 * a plain static server on 127.0.0.1 with `site.json` replaced by another data set.
 *
 * What a page should show is taken from the app's own model of the same data (`normalizeSite`) and,
 * for "every field is shown", from the raw file. How a page is laid out is judged inside the page
 * by `audit.ts`. Errors and requests are watched for every test by the `gate` fixture below.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test as base, type Page } from '@playwright/test';
import { normalizeSite } from '../../src/data/normalize';
import type { Project, Site } from '../../src/data/types';
import { projectHref } from '../../src/router';
import { auditPage, describeFocus, readTexts, tagByText, type FocusStop } from './audit';
import { datasets, IGNORED_MARKER, LONE_SURROGATE, XSS_PROBE_PATH, type Dataset } from './datasets';
import { serveDist, type Served } from './server';

const DIST = resolve(dirname(fileURLToPath(import.meta.url)), '../../dist');
const VIEWPORTS = [{ width: 360, height: 800 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }];
const PHONE = VIEWPORTS[0]!;
const DESKTOP = VIEWPORTS[2]!;
/*
 * The brief asks for no horizontal scroll at any width from 360 px up and checks the three sizes above.
 * These are the widths in between: one each side of every breakpoint of the style sheets, and the ends.
 */
const WIDTHS_BETWEEN = [400, 480, 575, 576, 639, 640, 767, 900, 1023, 1024, 1151, 1152, 1280, 1920];
const FIRST_LOAD_LIMIT = 1_500_000;
const DIST_LIMIT = 15 * 1024 * 1024;
/** Words of the public data; none may be left when another data set is served. */
const PUBLIC_WORDS = ['Soup', 'MePlay', 'trysoup'];

const size = ({ width, height }: { width: number; height: number }): string => `${width}×${height}`;
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const dataset = (name: Dataset['name']): Dataset => datasets.find((d) => d.name === name)!;

// ---- What one test knows about the site it is looking at ----------------------------------------

interface Gate {
  dataset: Dataset;
  served: Served;
  /** What the pages should show: the app's own model of the same data. */
  site: Site;
  /** Uncaught errors, console errors and warnings, failed or foreign requests and dialogs seen so far, on any page. */
  problems: string[];
  /** What the server saw that it should not have: a request for the XSS probe, a file of the build that is missing. */
  serverProblems(): string[];
  /** The picture of a project when the data names a picture file that the build holds; undefined otherwise. */
  pictureOf(project: Project): string | undefined;
  /** Opens a route with a full page load, as the jury does. */
  open(page: Page, hash?: string): Promise<void>;
  /** Moves an open page to another route, as a click on a link does. */
  go(page: Page, hash: string): Promise<void>;
}

/** Waits until fonts and pictures have arrived (or failed) and the page has been laid out with them. */
async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const laidOut = (): Promise<void> => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    await laidOut();
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => image.complete || new Promise((done) => {
      image.addEventListener('load', done, { once: true });
      image.addEventListener('error', done, { once: true });
    })));
    await laidOut();
  });
}

const test = base.extend<{ data: Dataset; gate: Gate }>({
  data: [datasets[0]!, { option: true }],

  /*
   * Serves the data set and watches every page of the test. Gate checks 4 to 6 hold for every
   * test in this file, whatever else it looks at: they are asserted here, after the test body.
   */
  gate: [async ({ data, context }, use) => {
    const served = await serveDist(data.data);
    // The page gets the data through JSON, so the expectation is built from the same round trip.
    const site = normalizeSite(JSON.parse(JSON.stringify(data.data)), `${served.url}site.json`);
    const inBuild = (address: string): boolean => {
      try {
        const file = join(DIST, decodeURIComponent(new URL(address).pathname));
        return existsSync(file) && statSync(file).isFile();
      } catch {
        return false;
      }
    };
    /**
     * Pictures the data names that are not in the build. Only these may fail to load:
     * gate check 4 covers the files of the build, and the brief says a data image may be missing.
     */
    const missingImages = new Set(site.projects.flatMap((p) => (p.image?.kind === 'local' && !inBuild(p.image.src) ? [p.image.src] : [])));
    const problems: string[] = [];

    await context.route('**/*', (route) => (route.request().url().startsWith(served.url) ? route.continue() : route.abort()));
    context.on('request', (request) => {
      if (!request.url().startsWith(served.url)) problems.push(`request outside the server: ${request.url()}`);
    });
    context.on('response', (response) => {
      if (response.status() >= 400 && !missingImages.has(response.url())) problems.push(`${response.status()} for ${response.url()}`);
    });
    context.on('requestfailed', (request) => {
      if (!missingImages.has(request.url())) problems.push(`failed request: ${request.url()} (${request.failure()?.errorText ?? 'no reason'})`);
    });
    context.on('weberror', (error) => problems.push(`uncaught error: ${error.error().message}`));
    context.on('console', (message) => {
      if (message.type() !== 'error' && message.type() !== 'warning') return;
      const aboutMissingImage = message.type() === 'error' && message.text().startsWith('Failed to load resource')
        && missingImages.has(message.location().url);
      if (!aboutMissingImage) problems.push(`console ${message.type()}: ${message.text()} (${message.location().url})`);
    });
    context.on('dialog', (dialog) => {
      problems.push(`dialog: ${dialog.type()} "${dialog.message()}"`);
      void dialog.dismiss().catch(() => {});
    });

    const serverProblems = (): string[] => served.requests.flatMap(({ path, status }) => [
      ...(path.startsWith(XSS_PROBE_PATH) ? [`markup from the data was parsed: the server was asked for ${path}`] : []),
      ...(status >= 400 && !missingImages.has(served.url + path.slice(1)) ? [`the server answered ${status} for ${path}`] : []),
    ]);

    try {
      await use({
        dataset: data,
        served,
        site,
        problems,
        serverProblems,
        pictureOf: ({ image }) => (image?.kind === 'local' && inBuild(image.src)
          && /\.(svg|png|jpe?g|gif|webp|avif)$/i.test(new URL(image.src).pathname) ? image.src : undefined),
        open: async (page, hash = '') => {
          await page.goto(served.url + hash);
          await page.waitForSelector('#main h1');
          await settle(page);
        },
        go: async (page, hash) => {
          await page.evaluate((target) => new Promise<void>((done) => {
            if (window.location.hash === target) {
              done();
              return;
            }
            window.addEventListener('hashchange', () => done(), { once: true });
            window.location.hash = target;
          }), hash);
          await settle(page);
        },
      });

      expect([...problems, ...serverProblems()], 'errors, failed requests, requests outside the server, dialogs').toEqual([]);
    } finally {
      await served.close();
    }
  }, { auto: true }],
});

// ---- What a page should show ---------------------------------------------------------------------

type Expected = [what: string, text: string];

/**
 * True for text whose only white space is single spaces, single line breaks and the one empty line
 * between paragraphs: text a page can show character for character.
 */
const plain = (text: string): boolean => text === text.trim() && !/[^\S \n]| {2}| \n|\n |\n{3}/.test(text);

/**
 * The expected texts that `pageText` does not contain. Plain text must be there character for character,
 * line breaks included, the way a check that knows nothing of the page would look for it; text with
 * tabs, runs of spaces or spaces around a line break is compared with its white space squashed, as the
 * browser lays it out.
 * `joined` is for page text that was put together from separate pieces: there all white space is squashed.
 */
function missingFrom(pageText: string, expected: Expected[], joined = false): string[] {
  const squashed = squash(pageText);
  return expected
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
const layoutDefects = (page: Page): Promise<string[]> => page.evaluate(auditPage, { ignoredMarker: IGNORED_MARKER });

/**
 * Gate check 2 and the home page requirements: the company, every project, nothing of the public data.
 * Returns one line per defect.
 */
async function homeDefects(page: Page, { site, dataset: served }: Gate): Promise<string[]> {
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
async function projectDefects(page: Page, { site, dataset: served, pictureOf }: Gate, project: Project): Promise<string[]> {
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

async function expectHome(page: Page, gate: Gate, where: string): Promise<void> {
  expect.soft([...(await homeDefects(page, gate)), ...(await layoutDefects(page))], where).toEqual([]);
}

async function expectProject(page: Page, gate: Gate, project: Project, where: string): Promise<void> {
  expect.soft([...(await projectDefects(page, gate, project)), ...(await layoutDefects(page))], where).toEqual([]);
}

async function checkHome(page: Page, gate: Gate): Promise<void> {
  await gate.open(page);
  await expectHome(page, gate, 'home');
}

/** The ids of the raw file that are as the brief defines an id (a-z, 0-9 and "-", up to 40), each once: the model is not asked. */
function wellFormedIds({ data }: Dataset): string[] {
  const entries: unknown[] = Array.isArray(data?.projects) ? data.projects : [];
  const ids = entries.map((entry) => (entry as { id?: unknown } | null)?.id)
    .filter((id): id is string => typeof id === 'string' && /^[a-z0-9-]{1,40}$/.test(id));
  return [...new Set(ids)];
}

/** Every project page, reached the way a visitor reaches it: from the home page, by the address of its card. */
async function checkProjects(page: Page, gate: Gate): Promise<void> {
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

// ---- The build and the tools of this suite -------------------------------------------------------

function filesUnder(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
    (entry.isDirectory() ? filesUnder(join(folder, entry.name)) : [join(folder, entry.name)]));
}

base.describe('build and tools', () => {
  base('index.html is at the root of dist and names only files of the build', () => {
    const page = readFileSync(join(DIST, 'index.html'), 'utf8');
    const addresses = [...page.matchAll(/\s(?:src|href)="([^"]*)"/g)].map((m) => m[1]!);
    expect(addresses.length).toBeGreaterThan(0);
    for (const address of addresses) {
      expect(address, 'a relative address').toMatch(/^\.\//);
      expect(existsSync(join(DIST, address)), `${address} exists in dist`).toBe(true);
    }
    for (const file of filesUnder(DIST).filter((f) => f.endsWith('.css'))) {
      const css = readFileSync(file, 'utf8');
      expect(css, `${file} imports nothing`).not.toMatch(/@import/);
      expect([...css.matchAll(/url\(\s*["']?([^"')]+)/g)].map((m) => m[1]!).filter((u) => /^([a-z]+:)?\/\//i.test(u)), `${file} loads nothing from another server`).toEqual([]);
    }
  });

  base('the build holds no text of the public data', () => {
    for (const file of filesUnder(DIST).filter((f) => /\.(html|js|css|svg)$/.test(f) && !f.startsWith(join(DIST, 'images')))) {
      const text = readFileSync(file, 'utf8').toLowerCase();
      for (const word of PUBLIC_WORDS) expect(text.includes(word.toLowerCase()), `"${word}" in ${file}`).toBe(false);
    }
  });

  base('dist is within the size limit', () => {
    const files = filesUnder(DIST);
    const total = files.reduce((sum, file) => sum + statSync(file).size, 0);
    console.log(`dist: ${total} bytes in ${files.length} files (limit ${DIST_LIMIT})`);
    expect(total).toBeLessThanOrEqual(DIST_LIMIT);
  });

  base('the server is a plain static server', async () => {
    const served = await serveDist({ marker: 'replaced' });
    try {
      expect(served.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
      const home = await fetch(served.url);
      expect([home.status, home.headers.get('content-type'), home.headers.get('content-encoding')]).toEqual([200, 'text/html; charset=utf-8', null]);
      expect(await home.text()).toBe(readFileSync(join(DIST, 'index.html'), 'utf8'));
      expect(await (await fetch(`${served.url}site.json`)).json()).toEqual({ marker: 'replaced' });
      expect((await fetch(`${served.url}favicon.svg`)).headers.get('content-type')).toBe('image/svg+xml');
      // No rewrites and no fallback to index.html: a route without "#" is a file that does not exist.
      for (const path of ['projects/any-id', 'index', 'assets/missing.js', '%2e%2e/package.json', 'site.json/']) {
        expect((await fetch(served.url + path)).status, path).toBe(404);
      }
      expect(served.requests.map((r) => r.status)).toEqual([200, 200, 200, 404, 404, 404, 404, 404]);
      expect(served.requests[0]).toEqual({ path: '/', status: 200, bytes: statSync(join(DIST, 'index.html')).size });
    } finally {
      await served.close();
    }
  });

  base('the data sets are what the suite relies on', () => {
    expect(datasets.map((d) => d.name)).toEqual(['public', 'stress', 'hostile-40', 'odd-ids', 'one']);
    const texts = (value: unknown): string[] => {
      if (typeof value === 'string') return [value];
      return value && typeof value === 'object' ? Object.entries(value).flatMap(([key, v]) => [key, ...texts(v)]) : [];
    };
    for (const { name, data } of datasets) {
      // The page is searched for these words, so the data must not hold them itself.
      expect(texts(data).filter((text) => /\bnull\b|\bundefined\b|\[object Object\]/i.test(text) || /\bNaN\b/.test(text)), `${name}: words the suite looks for`).toEqual([]);
      if (name === 'public') continue;
      for (const word of PUBLIC_WORDS) expect(JSON.stringify(data).toLowerCase(), `${name} is free of "${word}"`).not.toContain(word.toLowerCase());
    }

    const { company, projects } = dataset('hostile-40').data;
    expect(company.name).toContain('Zephyr Works');
    expect(company.name).toHaveLength(60);
    expect(projects).toHaveLength(40);
    const longest = (measure: (p: any) => number): number => Math.max(...projects.map(measure));
    const count = (value: unknown): number => (Array.isArray(value) ? value.length : 0);
    expect(longest((p) => (typeof p.description === 'string' ? p.description.length : 0))).toBe(6000);
    expect([longest((p) => count(p.links)), longest((p) => count(p.highlights)), longest((p) => count(p.features))]).toEqual([12, 6, 16]);
    const ids = projects.map((p: any) => String(p.id));
    expect(new Set(ids).size).toBeLessThan(ids.length);
    const singleBreak = (value: unknown): boolean => typeof value === 'string' && /[^\n]\n[^\n]/.test(value);
    for (const key of ['tagline', 'summary', 'description', 'audience', 'status_note']) {
      expect(projects.some((p: any) => singleBreak(p[key])), `a ${key} with a single line break`).toBe(true);
    }
    expect(singleBreak(company.about)).toBe(true);

    // Ids that are not as the brief defines one: each kind is there, and only the one that cannot be an address has no page.
    const odd = dataset('odd-ids').data.projects.map((p: any) => String(p.id));
    for (const id of ['50%', 'a%20b', 'a/b', '#/', '<b>id</b>']) expect(odd, id).toContain(id);
    expect(odd.filter((id: string) => id !== id.trim()), 'an id with white space around it').toHaveLength(1);
    expect(odd.filter((id: string) => id.toLowerCase() === 'kestrel-case'), 'ids that differ only by case').toHaveLength(2);
    expect(odd.filter((id: string) => id.replace(/\/$/, '') === 'kestrel-tail'), 'ids that differ only by a closing slash').toHaveLength(2);
    const pageless = normalizeSite(JSON.parse(JSON.stringify(dataset('odd-ids').data)), 'http://127.0.0.1/site.json').projects.filter((p) => !p.routable);
    expect(pageless.map((p) => p.id.includes(LONE_SURROGATE)), 'only the id that cannot be an address has no page').toEqual([true]);
    expect(dataset('one').data).toEqual({ company: { name: expect.any(String) }, projects: [{ id: expect.any(String), name: expect.any(String), status: expect.any(String) }] });
  });
});

// ---- The gate, for every data set at every size ---------------------------------------------------

/** The texts of the links and image values that are not web or mail addresses, page by page. */
function unsafeTexts(site: Site): [hash: string, texts: string[]][] {
  const texts = (links: { href?: string; label: string; address?: string }[]): string[] =>
    links.filter((link) => link.href === undefined).flatMap((link) => [link.label, ...(link.address === undefined ? [] : [link.address])]);
  const { email, links } = site.company;
  const pages: [string, string[]][] = [
    ['#/', [...texts(links), ...(email && email.href === undefined ? [email.text] : [])]],
    ...[...site.byId.values()].map((p): [string, string[]] =>
      [projectHref(p.id), [...texts(p.links), ...(p.image?.kind === 'text' ? [p.image.text] : [])]]),
  ];
  return pages.filter(([, list]) => list.length > 0);
}

for (const data of datasets) {
  // Enough to know which tests a data set calls for; each test builds its own model against its own server.
  const preview = normalizeSite(JSON.parse(JSON.stringify(data.data)), 'http://127.0.0.1/site.json');

  test.describe(data.name, () => {
    test.use({ data });

    for (const viewport of VIEWPORTS) {
      test.describe(size(viewport), () => {
        test.use({ viewport });
        test('home page', async ({ page, gate }) => {
          await checkHome(page, gate);
        });
        test('every project page', async ({ page, gate }) => {
          await checkProjects(page, gate);
        });
      });
    }

    // The two sets made to break a layout, at the widths the jury does not name.
    for (const width of data.name === 'stress' || data.name === 'hostile-40' ? WIDTHS_BETWEEN : []) {
      test.describe(`${width} wide`, () => {
        test.use({ viewport: { width, height: 900 } });
        test('home page and every project page', async ({ page, gate }) => {
          await checkProjects(page, gate);
        });
      });
    }

    test.describe('opened directly', () => {
      test.use({ viewport: PHONE });
      test('every /#/projects/<id> with a full page load', async ({ context, gate }) => {
        expect.soft(wellFormedIds(gate.dataset).filter((id) => !gate.site.byId.has(id)), 'ids of the file that get no page').toEqual([]);
        for (const project of gate.site.byId.values()) {
          /*
           * The address as the brief writes it: the id exactly as the file holds it, not as the model reads it.
           * When the id is not made of a-z, 0-9 and "-", the address its card links to is another one: both open the page.
           */
          const written: unknown = gate.dataset.data.projects[Number(project.key.slice(1))].id;
          for (const hash of new Set([`#/projects/${String(written)}`, projectHref(project.id)])) {
            const page = await context.newPage();
            await gate.open(page, hash);
            await expectProject(page, gate, project, `/${hash}`);
            await page.close();
          }
        }
      });
    });

    test.describe('first load', () => {
      test.use({ viewport: DESKTOP });
      test('home page is within the size limit', async ({ page, gate }) => {
        await gate.open(page);
        // Chromium warns in the console about a preloaded file that nothing used three seconds after the load.
        await page.waitForTimeout(3500);
        // The limit leaves out pictures from the data. The home page asks for none, so every request counts.
        const counted = gate.served.requests;
        expect(counted.filter((r) => /\.(svg|png|jpe?g|gif|webp|avif)$/i.test(r.path)), 'pictures asked for by the home page').toEqual([]);
        const total = counted.reduce((sum, r) => sum + r.bytes, 0);
        console.log(`first load, ${data.name}: ${total} bytes in ${counted.length} requests (limit ${FIRST_LOAD_LIMIT}): `
          + counted.map((r) => `${r.path} ${r.bytes}`).join(', '));
        expect(counted.map((r) => r.path), 'the page and its data were loaded').toEqual(expect.arrayContaining(['/', '/site.json']));
        expect(total).toBeLessThanOrEqual(FIRST_LOAD_LIMIT);
      });
    });

    // The filter bar is built from four projects up (FILTERS_FROM in src/views/home.ts).
    if (preview.projects.length >= 4) test.describe('search and filters', () => {
      test.use({ viewport: PHONE });
      test('hide and show cards without breaking the page', async ({ page, gate }) => {
        await gate.open(page);
        const search = page.locator('#project-search');
        const cardsShown = (): Promise<number> => page.locator('article.card[data-project-key]:visible').count();

        await search.fill('zz no project has these words');
        expect.soft(await cardsShown(), 'a search that matches nothing').toBe(0);
        expect.soft(await layoutDefects(page), 'a search that matches nothing').toEqual([]);

        // A word of the first project's name finds at least that project.
        const word = gate.site.projects[0]!.name.split(/\s+/).find((w) => w.length > 2) ?? gate.site.projects[0]!.name;
        await search.fill(word);
        expect.soft(await cardsShown(), `a search for "${word.slice(0, 40)}"`).toBeGreaterThan(0);
        expect.soft(await layoutDefects(page), `a search for "${word.slice(0, 40)}"`).toEqual([]);
        await search.fill('');

        // One toggle per status, and none when every project has the same one: the loop below cannot pass by doing nothing.
        const toggles = page.locator('.filters__status');
        const groups = gate.site.groups.length;
        expect(await toggles.count(), 'status toggles').toBe(groups > 1 ? groups : 0);
        for (let i = 0; i < await toggles.count(); i += 1) {
          await toggles.nth(i).click();
          expect.soft(await cardsShown(), `status ${i + 1} alone`).toBe(gate.site.groups[i]!.projects.length);
          expect.soft(await layoutDefects(page), `status ${i + 1} alone`).toEqual([]);
          await toggles.nth(i).click();
        }
        // With every filter lifted the page is the one a first visit shows.
        await expectHome(page, gate, 'home, filters lifted');
      });
    });

    if (unsafeTexts(preview).length > 0) test.describe('links that are not web or mail addresses', () => {
      test.use({ viewport: DESKTOP });
      test('are plain text, and clicking them does nothing', async ({ page, context, gate }) => {
        await gate.open(page);
        for (const [hash, texts] of unsafeTexts(gate.site)) {
          await gate.go(page, hash);
          const before = { url: page.url(), title: await page.title() };
          const tagged = await page.evaluate(tagByText, texts);
          expect.soft(tagged, `${hash}: each unsafe link shows its label and address`).toBeGreaterThanOrEqual(new Set(texts.map(squash)).size);
          for (let i = 0; i < tagged; i += 1) {
            const target = page.locator(`[data-gate-click="${i}"]`);
            expect.soft(await target.evaluate((el) => el.closest('a, button, [role="link"], [role="button"], [tabindex]:not([tabindex="-1"]), [onclick]') === null),
              `${hash}: "${squash(await target.innerText()).slice(0, 60)}" is not inside a control`).toBe(true);
            await target.click({ timeout: 5000 });
            expect.soft({ url: page.url(), title: await page.title() }, `${hash}: after a click on "${squash(await target.innerText()).slice(0, 60)}"`).toEqual(before);
          }
          expect.soft(context.pages(), `${hash}: no new window`).toHaveLength(1);
          expect.soft(await layoutDefects(page), `${hash}, after the clicks`).toEqual([]);
        }
      });
    });
  });
}

// ---- The checks themselves: each must fail on a page with the defect it is there to catch ---------

/** A defect to plant on a clean page: a style sheet, a change to the document, or both. */
interface Plant { css?: string; run?: (arg: string) => void; arg?: string }

/** Defects of layout, text and markup, each with the check of audit.ts that must report it. */
const LAYOUT_PLANTS: [check: string, on: 'home' | 'project', defect: Plant][] = [
  ['horizontal scroll', 'home', { css: '.card__title { white-space: nowrap; min-width: 900px }' }],
  ['outside the window', 'home', { css: 'html, body { overflow-x: clip } .card__tagline { position: relative; left: 300px }' }],
  ['sticks out of its container', 'home', { css: '.card__tagline { margin-inline-start: -8px }' }],
  ['text spills out of its box', 'home', { css: '.card__summary { height: 1em }' }],
  ['text spills out of its box', 'home', { css: '.card__title { white-space: nowrap; width: 5em }' }],
  ['overlap', 'home', { css: '.card__body { margin-top: -24px }' }],
  ['overlap', 'home', { css: '.card__more { margin: -20px }' }],
  // A label and a wrapping value as inline neighbours: no line of one touches the other, their rectangles do.
  ['overlapping boxes', 'home', { css: '.card__audience { display: block }' }],
  // A link stretched over its card by a pseudo-element: every text of the card is under the link.
  ['covered', 'home', { css: '.card { position: relative } .card__title > a::after { content: ""; position: absolute; inset: 0 }' }],
  ['covered', 'home', { css: '.card__summary { transform: translateY(-300vh) }' }],
  ['cut-off text', 'home', { css: '.card__summary { white-space: nowrap; overflow: hidden; text-overflow: ellipsis }' }],
  ['cut-off text', 'home', { css: '.card__summary { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 1; overflow: hidden }' }],
  ['cut-off text', 'home', { css: '.card__summary { max-height: 1.2em; overflow: hidden }' }],
  ['cut-off text', 'home', { css: '.hero { max-height: 80px; overflow: auto }' }],
  ['cut-off text', 'project', { css: '.install > pre { display: block; max-width: 6em; overflow-x: auto; white-space: pre }' }],
  // The usual recipe for text only screen readers get: a clipped 1px box.
  ['cut-off text', 'home', { css: '.section__note { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap }' }],
  ['cut-off text', 'home', { css: '.section__note { display: block; width: 1px; height: 1px }' }],
  ['empty box', 'home', { run: () => document.querySelector('main')!.insertAdjacentHTML('beforeend', '<div style="border: 1px solid; height: 40px"></div>') }],
  ['empty box', 'home', { run: () => { document.querySelector('.card__summary')!.textContent = ''; } }],
  ['empty box', 'project', { run: () => { document.querySelector('main dd')!.textContent = ''; } }],
  ['empty box', 'project', { run: () => document.querySelector('main section.detail > :last-child')!.remove() }],
  ['empty box', 'project', { run: () => document.querySelector('main')!.insertAdjacentHTML('beforeend', '<img alt="" src="data:image/png;base64,AAAA">') }],
  // Read crudely: room that shows nothing is an empty box, painted or not. A spacer, and a wrapper around nothing visible.
  ['empty box: <div.spacer>', 'home', { run: () => document.querySelector('main')!.insertAdjacentHTML('beforeend', '<div class="spacer" style="height: 24px"></div>') }],
  ['empty box: <div.wrap>', 'home', { run: () => document.querySelector('main')!.insertAdjacentHTML('beforeend', '<div class="wrap" style="min-height: 21px"><button hidden>Hidden</button></div>') }],
  // The idle live region may not take any room: not the line that used to be kept free for it, not a line of no height.
  ['empty box: the idle live region', 'home', { css: '.filters__result:empty { position: static; min-block-size: 1.3125rem }' }],
  ['empty box: the idle live region', 'home', { css: '.filters__result:empty { position: static }' }],
  ['empty box: the idle live region', 'project', { css: '.install__status { min-inline-size: 4rem }' }],
  ['skip link: it reaches', 'home', { css: '.skip-link { transform: none }' }],
  ['skip link: it adds scroll', 'home', { css: '.skip-link { left: 200vw !important; transform: none }' }],
  ['cut-off text: <select', 'home', { css: '.filters__select { text-overflow: ellipsis }' }],
  ['null or undefined', 'home', { run: () => { document.querySelector('.card__summary')!.textContent = 'The value is undefined here.'; } }],
  ['null or undefined', 'home', { run: () => { document.querySelector('.card__summary')!.textContent = 'Size: NaN GB'; } }],
  ['null or undefined', 'home', { run: () => document.querySelector('.card a')!.setAttribute('href', '#/projects/null') }],
  ['ignored field shown', 'home', { run: (marker) => { document.querySelector('.card__summary')!.textContent = marker; }, arg: IGNORED_MARKER }],
  ['script ran', 'home', { run: () => { document.title = 'XSS'; } }],
  ['script ran', 'home', { run: () => { (window as unknown as { __xss: number }).__xss = 1; } }],
  ['markup from data', 'home', { run: () => document.querySelector('.card__summary')!.insertAdjacentHTML('beforeend', '<b>bold</b>') }],
  ['markup from data', 'home', { run: () => document.querySelector('.card')!.setAttribute('onclick', 'void 0') }],
  ['unsafe link', 'home', { run: () => document.querySelector('.card a')!.setAttribute('href', 'javascript:void 0') }],
  ['foreign address', 'home', { run: () => document.querySelector('main')!.insertAdjacentHTML('beforeend', '<img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">') }],
];

test.describe('the checks catch a planted defect', () => {
  test.use({ data: dataset('stress'), viewport: PHONE });

  /** Loads a route afresh and plants the defect on it. */
  async function plant(page: Page, gate: Gate, hash: string, { css, run, arg = '' }: Plant): Promise<void> {
    await page.goto('about:blank');
    await gate.open(page, hash);
    if (css !== undefined) await page.addStyleTag({ content: css });
    if (run) await page.evaluate(run, arg);
    await settle(page);
  }

  /** A project with most fields, one that belongs to another, and one with links. */
  const samples = ({ site }: Gate): { full: Project; child: Project; linked: Project } => {
    const projects = [...site.byId.values()];
    return {
      full: projects.find((p) => p.install !== undefined && p.tags.length > 0 && p.summary !== undefined)!,
      child: projects.find((p) => p.parent?.project !== undefined)!,
      linked: projects.find((p) => p.links.length > 1)!,
    };
  };

  test('of layout, text or markup', async ({ page, gate }) => {
    const { full } = samples(gate);
    for (const [check, on, defect] of LAYOUT_PLANTS) {
      await plant(page, gate, on === 'project' ? projectHref(full.id) : '', defect);
      // A check is named alone ("overlap") or with the start of the finding it must make ("empty box: the idle live region").
      const found = (await layoutDefects(page)).filter((line) => line.startsWith(check.includes(':') ? check : `${check}:`));
      expect.soft(found, `"${check}" reports ${defect.css ?? String(defect.run)}`).not.toEqual([]);
    }
  });

  test('of missing content', async ({ page, gate }) => {
    const { full, child, linked } = samples(gate);
    const home: [RegExp, Plant][] = [
      [/no card for project/, { css: '.card:first-of-type { display: none }' }],
      [/not in the text: name of project/, { css: '.card__title { text-transform: uppercase }' }],
      [/not drawn: name of project/, { css: '.card__title a { color: transparent; transition: none }' }],
      [/not drawn: company name/, { css: '.hero__name, .wordmark, .site-footer__name { opacity: 0 }' }],
      [/not in the text: company\.tagline/, { css: '.hero__statement { display: none }' }],
      [/has no link to its page/, { run: () => document.querySelectorAll('.card a').forEach((a) => a.removeAttribute('href')) }],
      [/"Soup" from the public data/, { run: () => document.querySelector('footer')!.setAttribute('data-made-with', 'soup') }],
      [/text of the public data/, { run: (text) => document.querySelector('footer')!.append(text), arg: dataset('public').data.company.tagline }],
    ];
    for (const [expected, defect] of home) {
      await plant(page, gate, '', defect);
      expect.soft((await homeDefects(page, gate)).filter((line) => expected.test(line)), String(expected)).not.toEqual([]);
    }

    const pages: [Project, RegExp, Plant][] = [
      [full, /not in the text: summary/, { css: '.lead { display: none }' }],
      [full, /not drawn: tags\[0\]/, { css: '.chip { font-size: 0 }' }],
      [full, /not drawn: install/, { css: '.install code { visibility: hidden }' }],
      [full, /not in the text: status, in words/, { run: () => document.querySelector('main .badge')!.remove() }],
      // The status value as the file holds it: the row of the details that gives it, taken away.
      [full, /not in the text: status: /, { run: () => [...document.querySelectorAll('main .dl__row')].find((row) => row.querySelector('dt')!.textContent === 'Status')!.remove() }],
      // A kind may not pass because its word is somewhere else on the page: "Link" is in the heading "Links".
      [linked, /links\[0\] shows its kind as "Link"/, { run: () => { document.querySelector('main .link-icon__kind')!.textContent = 'Link'; } }],
      [linked, /links\[0\] does not show its kind/, { run: () => document.querySelectorAll('main .link-icon__kind').forEach((kind) => kind.remove()) }],
      [full, /the title is/, { run: () => { document.title = 'Something else'; } }],
      [full, /a picture that the data does not name/, { run: () => document.querySelector('main')!.append(new Image()) }],
      [child, /no link to the related project/, { run: () => document.querySelectorAll('main .related a').forEach((a) => a.removeAttribute('href')) }],
    ];
    for (const [project, expected, defect] of pages) {
      await plant(page, gate, projectHref(project.id), defect);
      expect.soft((await projectDefects(page, gate, project)).filter((line) => expected.test(line)), String(expected)).not.toEqual([]);
    }
  });

  test.describe('in data with a project that has no page', () => {
    test.use({ data: dataset('odd-ids') });
    test('of a link on its card', async ({ page, gate }) => {
      await plant(page, gate, '', {
        run: () => {
          const title = document.querySelector('.card:not(.card--link) .card__title')!;
          const link = document.createElement('a');
          link.href = '#/projects/planted';
          link.textContent = title.textContent;
          title.replaceChildren(link);
        },
      });
      expect((await homeDefects(page, gate)).filter((line) => /has a link, and the project has no page/.test(line))).not.toEqual([]);
    });
  });

  test('of an error, a failed request, a request to another server or a dialog', async ({ page, gate }) => {
    await gate.open(page);
    await page.evaluate(async () => {
      console.error('planted console error');
      setTimeout(() => { throw new Error('planted error'); });
      void Promise.reject(new Error('planted rejection'));
      alert('planted dialog');
      await fetch('./assets/planted-missing-file.js');
      await Promise.all(['https://example.com/planted.png', '/xss-probe.png?f=planted'].map((src) => new Promise((done) => {
        const image = new Image();
        image.addEventListener('error', done);
        image.src = src;
      })));
    });
    await settle(page);
    const seen = [...gate.problems, ...gate.serverProblems()].join('\n');
    for (const expected of [
      'console error: planted console error', 'uncaught error: planted error', 'uncaught error: planted rejection',
      'dialog: alert "planted dialog"', `404 for ${gate.served.url}assets/planted-missing-file.js`,
      'request outside the server: https://example.com/planted.png',
      'the server was asked for /xss-probe.png?f=planted', 'the server answered 404 for /assets/planted-missing-file.js',
    ]) expect.soft(seen, expected).toContain(expected);
    // All of it was planted: the test itself is clean.
    gate.problems.length = 0;
    gate.served.requests.length = 0;
  });
});

// ---- Both colour schemes, and motion ---------------------------------------------------------------

const background = (page: Page): Promise<string> => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

/** The longest transition or animation any element or pseudo-element would run, in seconds. */
function longestMotion(): number {
  const seconds = (list: string): number => Math.max(0, ...list.split(',').map((t) => parseFloat(t) * (t.trim().endsWith('ms') ? 0.001 : 1)));
  let longest = 0;
  for (const el of document.querySelectorAll('*')) {
    for (const pseudo of [null, '::before', '::after']) {
      const s = getComputedStyle(el, pseudo);
      longest = Math.max(longest, seconds(s.transitionDuration), s.animationName === 'none' ? 0 : seconds(s.animationDuration));
    }
  }
  return longest;
}

test.describe('dark scheme', () => {
  for (const [name, viewport, reducedMotion] of [
    ['stress', VIEWPORTS[0]!, 'no-preference'],
    ['stress', VIEWPORTS[1]!, 'reduce'],
    ['stress', VIEWPORTS[2]!, 'no-preference'],
    ['hostile-40', VIEWPORTS[0]!, 'reduce'],
    ['hostile-40', VIEWPORTS[2]!, 'no-preference'],
  ] as const) {
    test.describe(`${name} ${size(viewport)}${reducedMotion === 'reduce' ? ', reduced motion' : ''}`, () => {
      test.use({ data: dataset(name), viewport, colorScheme: 'dark', reducedMotion });
      test('home and every project page', async ({ page, gate }) => {
        await gate.open(page);
        const dark = await background(page);
        await page.emulateMedia({ colorScheme: 'light' });
        await settle(page);
        expect(await background(page), 'the page follows the system colour scheme').not.toBe(dark);
        await page.emulateMedia({ colorScheme: 'dark' });
        await settle(page);
        await expectHome(page, gate, 'home');
        await checkProjects(page, gate);
      });
    });
  }
});

test.describe('motion', () => {
  test.use({ data: dataset('stress'), viewport: DESKTOP });
  test('is off under prefers-reduced-motion', async ({ page, gate }) => {
    const [project] = [...gate.site.byId.values()].filter((p) => p.install !== undefined);
    for (const hash of ['#/', projectHref(project!.id)]) {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await gate.open(page);
      await gate.go(page, hash);
      expect(await page.evaluate(longestMotion), `${hash}: there is motion to turn off`).toBeGreaterThan(0.05);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      expect(await page.evaluate(longestMotion), `${hash}: motion under prefers-reduced-motion`).toBeLessThanOrEqual(0.001);
    }
  });
});

test.describe('a jump inside the page', () => {
  test.use({ data: dataset('stress'), viewport: DESKTOP });
  test('marks the heading it lands on for a moment, and not at all under prefers-reduced-motion', async ({ page, gate }) => {
    await gate.open(page);
    const jump = page.locator('.status-jump').last();
    const group = gate.site.groups[gate.site.groups.length - 1]!;
    const marked = (): Promise<string[]> => page.locator('[data-landed]').evaluateAll((list) => list.map((el) => (el as HTMLElement).innerText.trim()));
    const scrollEnded = (): Promise<void> => page.evaluate(() => new Promise<void>((done) => {
      let last = -1;
      const look = (): void => {
        if (window.scrollY === last) done();
        else {
          last = window.scrollY;
          setTimeout(look, 120);
        }
      };
      look();
    }));

    await jump.click();
    // The mark is put on with the click and stays for two seconds: the page is looked at while it is on.
    expect.soft(await layoutDefects(page), 'the page while the mark is on').toEqual([]);
    expect(await marked(), 'the heading of the group the count leads to').toEqual([group.heading]);
    const heading = page.locator('[data-landed]');
    expect(await heading.evaluate((el) => getComputedStyle(el).animationName), 'the mark is an animation').not.toBe('none');
    await scrollEnded();
    expect(await page.evaluate(() => document.querySelector('[data-landed]')?.getBoundingClientRect().top ?? -1), 'the marked heading is in the window')
      .toBeGreaterThanOrEqual(0);
    await expect(heading, 'the mark comes off when it has faded').toHaveCount(0, { timeout: 5000 });
    expect.soft(await layoutDefects(page), 'the page after the mark').toEqual([]);

    // A section control of the header marks the first heading of its section.
    await page.locator('.site-nav button', { hasText: 'About' }).click();
    expect(await marked(), 'the heading of the section the control leads to').toEqual(['About']);
    await expect(heading).toHaveCount(0, { timeout: 5000 });

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await jump.click();
    expect(await marked(), 'no mark under prefers-reduced-motion').toEqual([]);
    await scrollEnded();
    expect(await page.evaluate(() => document.activeElement?.getAttribute('data-group')), 'the jump itself still works').toBe(group.key);
    expect(await marked(), 'no mark under prefers-reduced-motion').toEqual([]);
  });
});

// ---- Cards -----------------------------------------------------------------------------------------

test.describe('a card', () => {
  test.use({ data: dataset('public'), viewport: DESKTOP });
  test('opens its project when pressed anywhere on it, and its text can still be selected', async ({ page, gate }) => {
    await gate.open(page);
    const project = [...gate.site.byId.values()].find((p) => p.summary !== undefined)!;
    const card = page.locator(`article.card[data-project-key="${project.key}"]`);
    const summary = card.locator('.card__summary');
    const hash = (): string => new URL(page.url()).hash;

    await summary.click();
    expect(hash(), 'a press on the summary').toBe(projectHref(project.id));
    await expect(page.locator('#main h1')).toHaveText(project.name);

    // Dragging over the text selects it and opens nothing.
    await gate.go(page, '#/');
    const box = (await summary.boundingBox())!;
    await page.mouse.move(box.x + 4, box.y + 8);
    await page.mouse.down();
    await page.mouse.move(box.x + Math.min(240, box.width - 4), box.y + 8, { steps: 6 });
    await page.mouse.up();
    expect(hash(), 'after selecting text').toBe('#/');
    expect((await page.evaluate(() => window.getSelection()!.toString())).length, 'selected characters').toBeGreaterThan(3);

    // A press on the edge of the card, where there is no text at all.
    await card.click({ position: { x: 6, y: 6 } });
    expect(hash(), 'a press on the padding of the card').toBe(projectHref(project.id));

    // Its own links still lead where they say.
    await gate.go(page, '#/');
    await card.getByRole('link', { name: `Details: ${project.name}` }).click();
    expect(hash(), 'a press on Details').toBe(projectHref(project.id));
  });
});

// ---- Fonts -----------------------------------------------------------------------------------------

test.describe('Kazakh text', () => {
  test.use({ data: dataset('stress'), viewport: DESKTOP });
  test('is set in the fonts of the page, not in a system font', async ({ page, gate }) => {
    // Қ, ә, ң and the other letters Kazakh adds to the Russian alphabet are in the "cyrillic-ext" files.
    const project = [...gate.site.byId.values()].find((p) => /[\u0492-\u04e9]/.test(p.name))!;
    expect(project, 'a project with a Kazakh name').toBeDefined();
    await gate.open(page, projectHref(project.id));
    const loaded = await page.evaluate(() => [...document.fonts]
      .filter((face) => face.status === 'loaded' && face.unicodeRange.toUpperCase().includes('U+460-52F'))
      .map((face) => face.family.replace(/"/g, '')).sort());
    expect(loaded, 'families whose Kazakh letters were loaded').toEqual(['Golos Text Variable', 'Literata Variable']);
    const files = gate.served.requests.filter((r) => /cyrillic-ext[^/]*\.woff2$/.test(r.path));
    expect(files.map((r) => r.status), 'the two files came from the build').toEqual([200, 200]);
  });
});

// ---- Back to the home page -------------------------------------------------------------------------

test.describe('the home page, on return from a project', () => {
  test.use({ data: dataset('stress'), viewport: PHONE });
  test('is where the reader left it, by Back and by "All projects"; the header controls go where they say', async ({ page, gate }) => {
    await gate.open(page);
    // The last card of the list: the one furthest from the top.
    const card = page.locator('article.card--link').last();
    const key = (await card.getAttribute('data-project-key'))!;
    const project = gate.site.projects.find((p) => p.key === key)!;
    const heading = page.locator('#main h1');
    const place = (): Promise<{ scroll: number; cardTop: number; focus: string | null }> => page.evaluate((k) => ({
      scroll: window.scrollY,
      cardTop: document.querySelector(`[data-project-key="${k}"]`)!.getBoundingClientRect().top,
      focus: document.activeElement?.closest('[data-project-key]')?.getAttribute('data-project-key') ?? document.activeElement?.tagName ?? null,
    }), key);
    /** Shows the card in the middle of the window, as a reader who scrolled to it has it. */
    const scrollToCard = async (): Promise<{ scroll: number; cardTop: number }> => {
      await card.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const { scroll, cardTop } = await place();
      expect(scroll, 'the card is far down the page').toBeGreaterThan(2000);
      return { scroll, cardTop };
    };
    const expectBack = async (left: { scroll: number; cardTop: number }, how: string): Promise<void> => {
      await expect(heading).toHaveText(gate.site.company.name);
      await settle(page);
      const now = await place();
      expect.soft(Math.abs(now.scroll - left.scroll), `${how}: the page is ${now.scroll}px down, it was left at ${left.scroll}px`).toBeLessThanOrEqual(2);
      expect.soft(Math.abs(now.cardTop - left.cardTop), `${how}: the card is where it was in the window`).toBeLessThanOrEqual(2);
      expect.soft(now.focus, `${how}: focus is on the card that was opened`).toBe(key);
    };

    let left = await scrollToCard();
    await card.locator('.card__title a').click();
    await expect(heading).toHaveText(project.name);
    expect(await page.evaluate(() => window.scrollY), 'a project page starts at its top').toBe(0);
    await page.goBack();
    await expectBack(left, 'Back');

    left = await scrollToCard();
    await card.locator('.card__more').click();
    await expect(heading).toHaveText(project.name);
    await page.locator('.back-link').click();
    await expectBack(left, '"All projects"');
    expect.soft(await layoutDefects(page), 'the home page, on return').toEqual([]);

    // The company name in the header leads to the top of the home page, not back to the card.
    await scrollToCard();
    await card.locator('.card__title a').click();
    await expect(heading).toHaveText(project.name);
    await page.locator('.wordmark').click();
    await expect(heading).toHaveText(gate.site.company.name);
    expect(await place(), 'the wordmark').toMatchObject({ scroll: 0, focus: 'H1' });

    // A section control leads to its section.
    await scrollToCard();
    await card.locator('.card__title a').click();
    await expect(heading).toHaveText(project.name);
    await page.locator('.site-nav button', { hasText: 'Projects' }).click();
    await expect(heading).toHaveText(gate.site.company.name);
    const section = await page.evaluate(() => ({
      top: document.getElementById('projects')!.getBoundingClientRect().top,
      focused: document.activeElement?.id,
    }));
    expect(section.focused, 'the control moves focus to its section').toBe('projects');
    expect(Math.abs(section.top), 'the section is at the top of the window').toBeLessThan(80);
  });
});

// ---- Keyboard --------------------------------------------------------------------------------------

test.describe('keyboard', () => {
  test.use({ data: dataset('public'), viewport: DESKTOP });
  test('Tab reaches the skip link first, then every control, each with a visible focus', async ({ page, gate }) => {
    await gate.open(page);
    // Nothing draws an outline before the keyboard is used, so an outline on a stop below is its focus indicator.
    expect(await page.evaluate(() => [...document.querySelectorAll('body *')].filter((el) => getComputedStyle(el).outlineStyle !== 'none').length)).toBe(0);

    const stops: FocusStop[] = [];
    for (let i = 0; i < 200; i += 1) {
      await page.keyboard.press('Tab');
      const stop = await page.evaluate(describeFocus);
      if (stop === null) break;
      stops.push(stop);
    }
    expect(stops.length, 'Tab leaves the page after the last control').toBeLessThan(200);
    expect(stops[0]?.matches.skipLink, `the first stop is the skip link, not ${stops[0]?.what}`).toBe(true);
    for (const kind of ['cardLink', 'filterControl', 'themeSwitch'] as const) {
      expect(stops.some((stop) => stop.matches[kind]), `Tab reaches a ${kind}`).toBe(true);
    }
    for (const stop of stops) {
      expect.soft(stop.indicator, `${stop.what} shows focus`).not.toBeNull();
      expect.soft(stop.onScreen, `${stop.what} is on screen when focused`).toBe(true);
    }
    console.log(`keyboard: ${stops.length} stops, all with a focus indicator`);
  });
});
