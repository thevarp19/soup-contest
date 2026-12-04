/*
 * A replay of the contest's automatic gate (brief, section 4.1) and of its automatic robustness
 * checks (section 4.2), against the built `dist/` served the way the jury serves it:
 * a plain static server on 127.0.0.1 with `site.json` replaced by another data set.
 *
 * What a page should show is taken from the app's own model of the same data (`normalizeSite`) and,
 * for "every field is shown", from the raw file. How a page is laid out is judged inside the page
 * by `audit.ts`. Errors and requests are watched for every test by the `gate` fixture (`fixture.ts`).
 *
 * This file is the gate itself: the build, then every data set at every size. `planted.spec.ts` proves
 * that each check fails on a page with the defect it is there to catch; `extras.spec.ts` covers both
 * colour schemes, motion, cards, fonts, the way back to the home page and the keyboard.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test as base } from '@playwright/test';
import { normalizeSite } from '../../src/data/normalize';
import type { Project, Site } from '../../src/data/types';
import { projectHref } from '../../src/router';
import { tagByText } from './audit';
import { datasets, LONE_SURROGATE } from './datasets';
import { checkHome, checkProjects, expectHome, expectProject, layoutDefects, wellFormedIds } from './expected';
import { dataset, DESKTOP, DIST, PHONE, PUBLIC_WORDS, size, squash, test, VIEWPORTS } from './fixture';
import { serveDist } from './server';

/*
 * The brief asks for no horizontal scroll at any width from 360 px up and checks three sizes.
 * These are the widths in between: one each side of every breakpoint of the style sheets, and the ends.
 */
const WIDTHS_BETWEEN = [400, 480, 575, 576, 639, 640, 767, 900, 1023, 1024, 1151, 1152, 1280, 1920];
const FIRST_LOAD_LIMIT = 1_500_000;
const DIST_LIMIT = 15 * 1024 * 1024;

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
    // An id next to its own percent-encoding, one where the plain id is valid encoding itself and one where it is not.
    for (const id of ['kestrel pair', '50%']) expect(odd, `${id} and its percent-encoding`).toEqual(expect.arrayContaining([id, encodeURIComponent(id)]));
    // "a%20b" stands alone: with no "a b" in the set, its address as written must still open it.
    expect(odd).not.toContain('a b');
    const pageless = normalizeSite(JSON.parse(JSON.stringify(dataset('odd-ids').data)), 'http://127.0.0.1/site.json').projects.filter((p) => !p.routable);
    expect(pageless.map((p) => p.id.includes(LONE_SURROGATE)), 'only the id that cannot be an address has no page').toEqual([true]);
    expect(dataset('one').data).toEqual({ company: { name: expect.any(String) }, projects: [{ id: expect.any(String), name: expect.any(String), status: expect.any(String) }] });
  });
});

// ---- The gate, for every data set at every size ---------------------------------------------------

/** The project whose id `written` is the percent-encoding of, when it is another id of the set; the suite's own reading, not the router's. */
function encodes(written: string, site: Site): Project | undefined {
  try {
    const decoded = decodeURIComponent(written);
    return decoded === written ? undefined : site.byId.get(decoded);
  } catch {
    return undefined;
  }
}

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
           * One exception: an id that is the percent-encoding of another id of the set. Written out, its address
           * is also the encoded address of that other project, and that is how it is read; its own page is at
           * the address its card links to.
           */
          const written = String(gate.dataset.data.projects[Number(project.key.slice(1))].id);
          const readAs = encodes(written, gate.site) ?? project;
          for (const [hash, shown] of new Map([[`#/projects/${written}`, readAs], [projectHref(project.id), project]])) {
            const page = await context.newPage();
            await gate.open(page, hash);
            await expectProject(page, gate, shown, `/${hash}`);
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
        // Firefox asks for the favicon with the page: it is a file of the build, not a picture from the data.
        expect(counted.filter((r) => r.path !== '/favicon.svg' && /\.(svg|png|jpe?g|gif|webp|avif)$/i.test(r.path)), 'pictures asked for by the home page').toEqual([]);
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
