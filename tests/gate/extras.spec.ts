/*
 * Beyond the gate: what the brief lists as extras and the behaviour around them. Both colour schemes
 * (with the full layout and content checks), motion and its switch, the whole-card press, fonts,
 * the way back to the home page, and the keyboard.
 */
import { expect, type Page } from '@playwright/test';
import { projectHref } from '../../src/router';
import { describeFocus, type FocusStop } from './audit';
import { checkProjects, expectHome, layoutDefects } from './expected';
import { dataset, DESKTOP, PHONE, settle, size, test, VIEWPORTS } from './fixture';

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

    // Forward to the project and Back again. A browser left to restore scroll positions itself moves the page
    // before the route change is reported, and the place kept for the home page is then the wrong one.
    await page.goForward();
    await expect(heading).toHaveText(project.name);
    await settle(page);
    expect(await page.evaluate(() => window.scrollY), 'a project page reached by Forward starts at its top').toBe(0);
    await page.goBack();
    await expectBack(left, 'Back, Forward, Back');
    await page.goForward();
    await expect(heading).toHaveText(project.name);
    await page.goBack();
    await expectBack(left, 'Back, Forward, Back, Forward, Back');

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
  test('Tab reaches the skip link first, then every control, each with a visible focus', async ({ page, gate, browserName }) => {
    // Safari moves to links on Tab only with Option held (or with "Press Tab to highlight each item" turned on).
    const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    await gate.open(page);
    // Nothing draws an outline before the keyboard is used, so an outline on a stop below is its focus indicator.
    expect(await page.evaluate(() => [...document.querySelectorAll('body *')].filter((el) => getComputedStyle(el).outlineStyle !== 'none').length)).toBe(0);

    const stops: FocusStop[] = [];
    for (let i = 0; i < 200; i += 1) {
      await page.keyboard.press(tab);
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
