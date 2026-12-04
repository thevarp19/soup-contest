/*
 * The checks themselves: each must fail on a page with the defect it is there to catch.
 * A check that cannot fail proves nothing, so every one of them is run against a clean page of the
 * stress data with one defect planted in it, and has to report it.
 */
import { expect, type Page } from '@playwright/test';
import type { Project } from '../../src/data/types';
import { projectHref } from '../../src/router';
import { IGNORED_MARKER } from './datasets';
import { homeDefects, layoutDefects, projectDefects } from './expected';
import { dataset, PHONE, settle, test, type Gate } from './fixture';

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
  ['cut-off text', 'home', { css: '#projects .section__note { display: block; width: 1px; height: 1px; padding: 0; border: 0 }' }],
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
      [/not in the text: name of project/, { css: '.card__title, .glance__name { text-transform: uppercase }' }],
      [/not drawn: name of project/, { css: '.card__title a, .glance__name { color: transparent; transition: none }' }],
      [/not drawn: company name/, { css: '.hero__name, .wordmark, .site-footer__name { opacity: 0 }' }],
      [/not in the text: company\.tagline/, { css: '.hero__statement { display: none }' }],
      [/has no link to its page/, { run: () => document.querySelectorAll('.card a, .glance a').forEach((a) => a.removeAttribute('href')) }],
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
