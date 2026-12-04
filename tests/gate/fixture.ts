/*
 * What every test of the suite stands on: the sizes the jury checks, the `gate` fixture that serves
 * a data set from the built `dist/` and watches every page for errors and requests, and the wait
 * for a page to settle.
 */
import { existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test as base, type Page } from '@playwright/test';
import { normalizeSite } from '../../src/data/normalize';
import type { Project, Site } from '../../src/data/types';
import { datasets, XSS_PROBE_PATH, type Dataset } from './datasets';
import { serveDist, type Served } from './server';

export const DIST = resolve(dirname(fileURLToPath(import.meta.url)), '../../dist');
/** The three sizes the brief names. */
export const VIEWPORTS = [{ width: 360, height: 800 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }];
export const PHONE = VIEWPORTS[0]!;
export const DESKTOP = VIEWPORTS[2]!;
/** Words of the public data; none may be left when another data set is served. */
export const PUBLIC_WORDS = ['Soup', 'MePlay', 'trysoup'];

export const size = ({ width, height }: { width: number; height: number }): string => `${width}×${height}`;
export const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
export const dataset = (name: Dataset['name']): Dataset => datasets.find((d) => d.name === name)!;

// ---- What one test knows about the site it is looking at ----------------------------------------

export interface Gate {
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
export async function settle(page: Page): Promise<void> {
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

export const test = base.extend<{ data: Dataset; gate: Gate }>({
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
    // WebKit gives a rejected promise as "Error: <message>"; the others give the message alone.
    context.on('weberror', (error) => problems.push(`uncaught error: ${error.error().message.replace(/^Error: /, '')}`));
    context.on('console', (message) => {
      if (message.type() !== 'error' && message.type() !== 'warning') return;
      const aboutMissingImage = message.type() === 'error' && message.text().startsWith('Failed to load resource')
        && missingImages.has(message.location().url);
      // WebKit never hands a fetch() the response of a <link rel="preload" as="fetch">, so it asks for the data
      // twice and says so. Chromium and Firefox use the preload: there the same warning is still a defect.
      const webkitUnusedPreload = context.browser()?.browserType().name() === 'webkit' && message.type() === 'warning'
        && message.text() === `The resource ${served.url}site.json was preloaded using link preload but not used within a few seconds from the window's load event. Please make sure it wasn't preloaded for nothing.`;
      if (!aboutMissingImage && !webkitUnusedPreload) problems.push(`console ${message.type()}: ${message.text()} (${message.location().url})`);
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
