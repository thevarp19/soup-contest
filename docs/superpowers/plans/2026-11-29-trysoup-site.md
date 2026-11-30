# The new trysoup.dev Implementation Plan

> A process document, written before implementation. Where it differs from the code or the
> README, the code and the README are authoritative.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A static two-view site (home + project page) that renders any `site.json` safely, clearly and beautifully, and passes the contest's automatic gate.

**Architecture:** Vite + TypeScript, no UI framework. One data layer turns raw JSON into a clean model; views and components build DOM with `textContent` only from that model. A hash router switches between views. A Playwright suite replays the jury's gate against the built `dist`.

**Tech Stack:** Vite, TypeScript (strict), plain CSS with custom properties, Vitest, @playwright/test (Chromium), Lighthouse, `@fontsource*` packages for self-hosted fonts.

**Spec:** `docs/superpowers/specs/2026-11-29-trysoup-site-design.md` (requirements source: `frontend-brief-en.pdf`). Read both before any task.

## Global Constraints

- Repo root is `/Users/yerlanjumabayev/dev/soup-contest`. All paths below are relative to it.
- No text about the company or a project in source, `index.html`, `<title>` or meta. Only interface words. Interface language: English.
- Data reaches the DOM only via `textContent` / safe attributes. `innerHTML`, `insertAdjacentHTML`, `outerHTML`, `document.write` are banned in `src/` (static inline SVG icons are created with `createElementNS` or imported as static strings that never include data).
- Clickable data links: only `http:`, `https:`, `mailto:`.
- No request outside the page origin at load. No CDN, no remote fonts. Cross-origin data images are never auto-loaded.
- No line clamps or ellipsis on data text. Never render `null`, `undefined`, or an empty labelled box.
- No horizontal page scroll from 360 px up.
- `fetch("./site.json")`; Vite `base: "./"`.
- First load of home ≤ 1500 KB uncompressed (target ≤ 250 KB); `dist` ≤ 15 MB.
- Motion off under `prefers-reduced-motion`. WCAG AA contrast in light and dark.
- Commit after each task (conventional commit messages). Never commit `frontend-brief-en.pdf` or `frontend-kit/` (git-ignored; kit data is copied where needed).

## Review Focus

1. `site.json` is valid JSON of the wrong shape (an array, `projects` not a list, `company` missing or a string) → error view or sensible partial render, never an uncaught exception. *(test in Task 2)*
2. Zero projects, or exactly one → home shows the company and a calm empty message / a layout that still looks intentional. *(Task 2 unit, Task 8 gate data set `one`)*
3. Route variants: `#/projects/<id>/`, unknown id, percent-encoded id, `#/garbage`, empty hash → correct view or not-found, never a blank page. *(Task 3)*
4. `localStorage` or `navigator.clipboard` unavailable or throwing → theme still follows the system, copy falls back to selecting the command, no error. *(Task 4, Task 6)*
5. Filters that match nothing, and 40 projects all in one status → empty message with reset; page stays usable. *(Task 7, Task 8 data set `hostile-40`)*

---

## File Structure

```
index.html                  neutral shell, theme bootstrap, #app
vite.config.ts  tsconfig.json  package.json  .gitignore  README.md
public/site.json            copy of frontend-kit/site.json
public/images/              copy of frontend-kit/images/
src/main.ts                 boot
src/dom.ts                  h(), svgIcon(), clear()
src/router.ts               hash routing
src/data/types.ts           model types
src/data/text.ts            presence/coercion helpers
src/data/url.ts             safe links, image resolution
src/data/status.ts          status catalogue
src/data/normalize.ts       raw JSON -> Site
src/data/load.ts            fetch + normalize
src/views/{home,project,not-found,load-error}.ts
src/components/{header,footer,theme-switch,status-badge,project-card,link-list,
                highlights,features,install,filters,icons}.ts
src/styles/{tokens,base,layout,components}.css
tests/unit/*.test.ts        Vitest
tests/gate/{server.ts,datasets.ts,gate.spec.ts}   Playwright
tests/fixtures/site.stress.json                   copy of kit stress file
scripts/{zip.mjs,lighthouse.mjs}
```

---

### Task 1: Scaffold and build pipeline

**Files:** Create `package.json`, `vite.config.ts`, `tsconfig.json`, `.gitignore`, `index.html`, `src/main.ts`, `public/site.json`, `public/images/soup-wall-mark.svg`, `tests/fixtures/site.stress.json`, `scripts/zip.mjs`.

**Produces:** npm scripts `dev`, `build` (`tsc --noEmit && vite build`), `test` (`vitest run`), `zip`, and later `check`, `lighthouse`. `dist/` with `index.html`, `site.json`, `images/` at its root.

- [ ] **Step 1:** `git init` in the repo root. `.gitignore`: `node_modules`, `dist`, `dist.zip`, `frontend-kit/`, `*.pdf`, `.DS_Store`, `test-results`, `playwright-report`, `.lighthouse`.
- [ ] **Step 2:** `package.json` (`"type": "module"`, private) with devDependencies `vite`, `typescript`, `vitest`, `jsdom`. `tsconfig.json` strict, `noUncheckedIndexedAccess`, target ES2020. `vite.config.ts`: `base: "./"`, `build.target: "es2020"`, vitest `environment: "jsdom"`, `include: ["tests/unit/**/*.test.ts"]`.
- [ ] **Step 3:** Copy `frontend-kit/site.json` → `public/site.json`, `frontend-kit/images/*` → `public/images/`, `frontend-kit/site.stress.json` → `tests/fixtures/site.stress.json`.
- [ ] **Step 4:** `index.html`: `<html lang="en">`, `<title>Loading…</title>`, viewport meta, `<meta name="color-scheme" content="light dark">`, `<link rel="preload" href="./site.json" as="fetch" crossorigin="anonymous">`, `<div id="app"></div>`, module script `/src/main.ts`. No description meta, no company words. `src/main.ts` placeholder that logs nothing and renders nothing yet.
- [ ] **Step 5:** `scripts/zip.mjs`: runs `zip -r ../dist.zip .` from inside `dist/` (so `index.html` is at the archive root), deleting any previous `dist.zip` first; exits non-zero if `dist/index.html` is missing.
- [ ] **Step 6:** Verify: `npm install && npm run build && npm run zip && unzip -l dist.zip | grep -E ' (index\.html|site\.json)$'` prints both files with no folder prefix.
- [ ] **Step 7:** Commit `chore: scaffold vite + typescript build`.

---

### Task 2: Data layer

**Files:** Create `src/data/{types,text,url,status,normalize,load}.ts`; tests `tests/unit/{text,url,normalize}.test.ts`.

**Produces (exact):**

```ts
// types.ts
export type StatusKind = 'released' | 'beta' | 'in_development' | 'archived' | 'other';
export interface Status { kind: StatusKind; key: string; label: string; note?: string }
//   key: kind for known statuses, the raw string for 'other' (used for grouping/filtering)
export interface SafeLink { kind: string; kindLabel: string; label: string; href?: string; address?: string }
//   href present only when clickable; address = visible url/host text (raw url when not clickable)
export interface Highlight { value?: string; label?: string }
export interface Feature { title?: string; text?: string }
export type ProjectImage =
  | { kind: 'local'; src: string } | { kind: 'external'; href: string } | { kind: 'text'; text: string };
export interface Project {
  key: string;            // unique per array entry: `p${index}`
  id: string; routable: boolean;   // routable=false for unusable or non-first duplicate ids
  name: string; status: Status; featured: boolean;
  tagline?: string; summary?: string; audience?: string; category?: string;
  license?: string; install?: string; updated?: string;
  description: string[]; tags: string[];
  links: SafeLink[]; highlights: Highlight[]; features: Feature[];
  image?: ProjectImage;
  parent?: { id: string; project?: Project };
  children: Project[];
}
export interface Company { name: string; tagline?: string; about: string[];
  email?: { text: string; href?: string }; links: SafeLink[] }
export interface StatusGroup { key: string; kind: StatusKind; label: string; heading: string; projects: Project[] }
export interface Site { company: Company; projects: Project[]; groups: StatusGroup[];
  byId: Map<string, Project>; categories: string[] }

// text.ts
export function str(v: unknown): string | undefined   // trimmed string; numbers/booleans stringified; ''/null/objects -> undefined
export function list(v: unknown): unknown[]            // non-arrays -> []
export function paragraphs(v: unknown): string[]       // split on /\n\s*\n/, trimmed, empties dropped
// url.ts
export function safeHref(url: unknown): string | undefined         // only http:, https:, mailto:
export function toLink(raw: unknown): SafeLink | undefined
export function resolveImage(raw: unknown, baseUrl: string): ProjectImage | undefined
// status.ts
export const STATUS_ORDER: StatusKind[]                 // released, beta, in_development, archived, other
export function toStatus(raw: unknown, note: unknown): Status
export function groupHeading(status: Status): string
// normalize.ts
export function normalizeSite(raw: unknown, baseUrl: string): Site   // throws SiteDataError only when raw is not an object
export class SiteDataError extends Error {}
// load.ts
export async function loadSite(): Promise<Site>          // fetch('./site.json'), baseUrl = response.url
```

Pinned values: status labels `Available now` / `Beta` / `In development` / `Archived`; group headings `Available now` / `In beta — try it early` / `In development — not ready yet` / `Archived — no longer maintained`; unknown status → label and heading are the raw string, each distinct raw value is its own group, placed after archived in first-seen order. Kind labels: `site`→`Website`, `docs`→`Docs`, `github`→`GitHub`, `download`→`Download`, `paper`→`Paper`, `video`→`Video`, `community`→`Community`, `social`→`Social`, anything else→`Link`. Link label fallback: label → kindLabel. A link with neither label nor url is dropped. Missing `company.name` → `"Untitled"`; missing project `name` → its id → `"Untitled project"`; missing `status` → kind `other` with label `Status unknown`. Sort inside a group: featured first, then `updated` descending (unparseable last), then name with `localeCompare`. `parent` equal to own id is treated as an unknown parent. Image: `new URL(image, baseUrl)`; same origin + http(s) → `local`; other-origin http(s) → `external`; anything else → `text`.

- [ ] **Step 1: Write failing tests.** Cover at least:

```ts
// url.test.ts
expect(safeHref('https://a.example/x')).toBe('https://a.example/x');
expect(safeHref('mailto:a@b.co')).toBe('mailto:a@b.co');
for (const bad of ['javascript:alert(1)', ' JaVaScRiPt:alert(1)', 'data:text/html,x', 'vbscript:x', '/relative', 'ftp://x', '', null, 42, {}])
  expect(safeHref(bad)).toBeUndefined();
expect(toLink({ kind: 'site', label: 'javascript link', url: "javascript:document.title='XSS'" }))
  .toMatchObject({ label: 'javascript link', href: undefined, address: "javascript:document.title='XSS'" });
expect(toLink({ kind: 'weird', url: 'https://a.example' })).toMatchObject({ kindLabel: 'Link', label: 'Link' });
expect(toLink({})).toBeUndefined();
expect(resolveImage('images/a.png', 'http://127.0.0.1:8000/site.json')).toEqual({ kind: 'local', src: 'http://127.0.0.1:8000/images/a.png' });
expect(resolveImage('https://cdn.example/a.png', 'http://127.0.0.1:8000/site.json')).toEqual({ kind: 'external', href: 'https://cdn.example/a.png' });
expect(resolveImage('javascript:x', 'http://127.0.0.1:8000/site.json')).toEqual({ kind: 'text', text: 'javascript:x' });

// normalize.test.ts — uses public/site.json and tests/fixtures/site.stress.json
const stress = normalizeSite(stressJson, BASE);
expect(stress.projects).toHaveLength(stressJson.projects.length);          // nothing discarded
expect(JSON.stringify(stress, replacerDroppingCycles)).not.toMatch(/\bnull\b|undefined/);
expect(byId('acme-orphan').parent).toEqual({ id: 'no-such-project' });      // no project
expect(byId('acme-01').children.map(p => p.id)).toContain('acme-child');
expect(byId('acme-status').status).toMatchObject({ kind: 'other', label: 'sunset_2027' });
expect(byId('acme-html').name).toBe('<b>Not bold</b> & <i>not italic</i>'); // untouched text
expect(byId('acme-html').links[0].href).toBeUndefined();
expect(stress.groups.map(g => g.kind)).toEqual(['released', 'beta', 'in_development', 'archived', 'other']);
// four "absent" forms are equal
for (const v of [undefined, null, '', '   ', []]) expect(normalizeSite({ company: { name: 'X' }, projects: [{ id: 'a', name: 'A', status: 'beta', tagline: v, tags: v, links: v }] }, BASE).projects[0]).toMatchObject({ tagline: undefined, tags: [], links: [] });
// Review Focus 1 & 2
for (const raw of [{}, { company: 'x' }, { company: {}, projects: 'nope' }, { projects: [null, 5, 'x', {}] }]) expect(() => normalizeSite(raw, BASE)).not.toThrow();
for (const raw of [null, [], 'x', 7]) expect(() => normalizeSite(raw, BASE)).toThrow(SiteDataError);
expect(normalizeSite({ company: { name: 'X' } }, BASE).projects).toEqual([]);
// duplicates and odd types
const dup = normalizeSite({ company: { name: 'X' }, projects: [{ id: 'a', name: 'One', status: 'beta' }, { id: 'a', name: 'Two', status: 'beta' }, { id: 7, name: 9, status: true }] }, BASE);
expect(dup.projects.map(p => [p.name, p.routable])).toEqual(expect.arrayContaining([['One', true], ['Two', false], ['9', true]]));
expect(dup.byId.get('a')!.name).toBe('One');
// tags de-duplicated, self-parent, sort order (featured, then updated desc, then name)
```

- [ ] **Step 2:** Run `npm test` — expect failures (modules missing).
- [ ] **Step 3:** Implement the six modules to the signatures and pinned values above. `normalize.ts` is the only file that reads raw fields; build projects first, then resolve parents/children in a second pass, then groups and `categories` (sorted, unique).
- [ ] **Step 4:** `npm test` passes; `npm run build` passes type-check.
- [ ] **Step 5:** Commit `feat: data layer that normalizes site.json into a safe model`.

---

### Task 3: DOM helper, router, boot, fallback views

**Files:** Create `src/dom.ts`, `src/router.ts`, `src/views/{not-found,load-error}.ts`, temporary minimal `src/views/{home,project}.ts`; modify `src/main.ts`; tests `tests/unit/{dom,router}.test.ts`.

**Consumes:** `loadSite`, `Site`, `Project` (Task 2).

**Produces:**

```ts
// dom.ts
type Child = Node | string | undefined | false;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | null, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K];
//   Props: { class?, id?, href?, dir?, hidden?, type?, role?, tabIndex?, dataset?, aria?: Record<string,string>, attrs?: Record<string,string>, on?: { [event]: handler } }
//   string children become text nodes. undefined/false children are skipped. No HTML parsing, ever.
export function text(tag, cls: string, value: string): HTMLElement   // data text: sets dir="auto"
export function clear(node: Element): void
// router.ts
export type Route = { name: 'home' } | { name: 'project'; id: string } | { name: 'not-found' };
export function parseHash(hash: string): Route
export function projectHref(id: string): string          // '#/projects/' + encodeURIComponent(id)
export function startRouter(render: (route: Route) => void): void   // renders now and on hashchange
// views
export type View = { title: string; node: HTMLElement };   // title = document.title for the view
export function homeView(site: Site): View
export function projectView(site: Site, project: Project): View
export function notFoundView(site: Site): View
export function loadErrorView(): View
```

`main.ts`: `loadSite()` → `startRouter`; on each route: build view, replace `#app` content (header/main/footer shell comes in Task 4), set `document.title` (home: company name; project: `${project.name} — ${company.name}`; not-found: `Page not found — ${company.name}`), scroll to top, move focus to the view's `h1` (`tabindex="-1"`) except on first load. Home anchors like `#about` must not be treated as routes: in-page section links are implemented as buttons/JS scroll, not as hash hrefs. `loadSite` rejection → `loadErrorView()` with title `Content unavailable` and a `Try again` button that reloads; nothing is thrown past `main`.

- [ ] **Step 1: Failing tests.**

```ts
expect(parseHash('')).toEqual({ name: 'home' });
expect(parseHash('#')).toEqual({ name: 'home' });
expect(parseHash('#/')).toEqual({ name: 'home' });
expect(parseHash('#/projects/soup-cli')).toEqual({ name: 'project', id: 'soup-cli' });
expect(parseHash('#/projects/soup-cli/')).toEqual({ name: 'project', id: 'soup-cli' });
expect(parseHash('#/projects/a%20b')).toEqual({ name: 'project', id: 'a b' });
expect(parseHash('#/projects/%E0%A4%A')).toEqual({ name: 'not-found' });      // malformed encoding
expect(parseHash('#/projects/')).toEqual({ name: 'not-found' });
expect(parseHash('#/garbage')).toEqual({ name: 'not-found' });
expect(projectHref('a b')).toBe('#/projects/a%20b');
// dom
const el = h('p', null, '<img src=x onerror=alert(1)>');
expect(el.children).toHaveLength(0); expect(el.textContent).toBe('<img src=x onerror=alert(1)>');
expect(h('div', null, undefined, false, 'a').childNodes).toHaveLength(1);
```

- [ ] **Step 2:** Run tests, see them fail. **Step 3:** Implement. Temporary `homeView` lists project names as links; temporary `projectView` shows name + summary (replaced in Tasks 5–6). A project route whose id is not in `site.byId` renders `notFoundView`.
- [ ] **Step 4:** `npm test && npm run build`, then serve `dist` (`python3 -m http.server -d dist 8000`) and confirm `/#/projects/soup-cli` shows the name and summary and the console is clean.
- [ ] **Step 5:** Commit `feat: hash router, text-only DOM helper, boot and fallback views`.

---

### Task 4: Design system, shell and theme

**Use the `frontend-design:frontend-design` skill first.** Direction from the spec: serious product company, calm and editorial, generous spacing, strong type hierarchy, brand-neutral.

**Files:** Create `src/styles/{tokens,base,layout,components}.css`, `src/components/{header,footer,theme-switch,icons,status-badge}.ts`; modify `index.html`, `src/main.ts`; test `tests/unit/theme.test.ts`.

**Consumes:** `h`, `Site`, `Status`.

**Produces:**

```ts
export function appShell(site: Site): { root: HTMLElement; main: HTMLElement }   // header + <main id="main"> + footer
export function themeSwitch(): HTMLElement
export function initTheme(): void                 // also mirrored by a tiny inline script in index.html before first paint
export function statusBadge(status: Status): HTMLElement   // icon + label (+ note as separate text)
export function icon(name: IconName): SVGElement  // inline SVG, aria-hidden; names cover link kinds, statuses, copy, check, theme, arrow, search
```

Requirements:
- Fonts via `@fontsource-variable/*` or `@fontsource/*` (OFL), imported with only `latin`, `latin-ext`, `cyrillic` subsets; at most two families; `font-display: swap`; preload the primary text font file. System fallbacks listed for Arabic/CJK/emoji. No remote URLs.
- `tokens.css`: colour, type scale, spacing, radius, shadow tokens on `:root`; dark set under `@media (prefers-color-scheme: dark)` for `:root:not([data-theme="light"])` and under `:root[data-theme="dark"]`. Four status colours + neutral for unknown, each AA on its background in both themes.
- `base.css`: reset, `html { overflow-wrap: anywhere }`, `* { min-width: 0 }`, `img { max-width: 100% }`, visible `:focus-visible` ring, skip link, `@media (prefers-reduced-motion: reduce)` zeroing transitions/animations.
- Header: company name as text wordmark linking to `#/`, `Projects` and `About` controls (scroll on home, navigate home then scroll elsewhere), theme switch (a button cycling light/dark with `aria-pressed`/label; choice stored in `localStorage["theme"]` inside try/catch). Footer: company name, email, company links (rendering shared with Task 5's link list is fine — footer may ship minimal here).
- Long company name (60 unbroken chars) must not break the header at 360 px.

- [ ] **Step 1: Failing test** (Review Focus 4): with `localStorage.getItem`/`setItem` stubbed to throw, `initTheme()` and clicking the switch do not throw and `document.documentElement.dataset.theme` toggles.
- [ ] **Step 2:** Implement. **Step 3:** `npm test && npm run build`; check `dist` in a browser at 360/768/1440 in both themes; `grep -rE "https?://(fonts|cdn)" dist` prints nothing.
- [ ] **Step 4:** Commit `feat: design tokens, self-hosted fonts, shell and theme switch`.

---

### Task 5: Home view

**Files:** Rewrite `src/views/home.ts`; create `src/components/{project-card,link-list}.ts`; extend CSS; test `tests/unit/home.test.ts`.

**Consumes:** `Site`, `StatusGroup`, `Project`, `SafeLink`, `h`, `text`, `statusBadge`, `icon`, `projectHref`.

**Produces:**

```ts
export function projectCard(project: Project): HTMLElement   // <article data-project-key data-status data-category>, featured variant
export function linkList(links: SafeLink[], opts?: { showAddress?: boolean }): HTMLElement | undefined   // undefined when empty
export function homeView(site: Site): View   // sections: hero, #projects (one <section data-group> per StatusGroup), #about
```

Content rules (spec "Home view"): hero = `h1` company name, tagline as the lead statement, first `about` paragraph, and a status summary line (`3 available now · 2 in beta · …`, each a button scrolling to its group; counts of zero omitted). Interface intro copy, if any, must not name a company or project. Each group has an `h2` heading (`groupHeading`) and count. Card: name (`h3`, link to project page when `routable`), status badge + note, tagline, full summary, `For: <audience>`, category, `Part of <parent name>` link when the parent resolves, `Featured` marker, `Details` link. Featured cards span wider on ≥ 768 px. About: all paragraphs, email (link when `href`), `linkList(company.links)`. With no projects: `No projects yet.` in place of groups. A non-clickable link renders as label + address text with no `<a>`.

- [ ] **Step 1: Failing tests** (jsdom, both data files): every project name appears in `homeView(site).node.textContent`; company name appears; no `null`/`undefined` in text; no element in the view is empty of both text and media (walk `section, article, ul, p, dl, div` and assert `textContent.trim() !== ''` or contains `img/svg`); `querySelectorAll('a[href^="javascript"]')` is empty; the `acme-html` card contains the literal text `<b>Not bold</b>` and no `<b>` element; empty-site case shows `No projects yet.`; `{company:{name:'X'}}` renders without tagline/about sections.
- [ ] **Step 2:** Implement and style. **Step 3:** `npm test && npm run build`; check with both data files (swap `dist/site.json`) at 360/768/1440.
- [ ] **Step 4:** Commit `feat: home view with status groups and project cards`.

---

### Task 6: Project view

**Files:** Rewrite `src/views/project.ts`; create `src/components/{highlights,features,install}.ts`; extend CSS; test `tests/unit/project.test.ts`.

**Consumes:** as Task 5, plus `linkList`.

**Produces:**

```ts
export function highlights(items: Highlight[]): HTMLElement | undefined
export function features(items: Feature[]): HTMLElement | undefined
export function installBlock(command: string): HTMLElement      // <pre><code> + Copy button + aria-live status
export function projectView(site: Site, project: Project): View
```

Order: back link (`All projects`), `h1` name, status badge + note + `Featured`, tagline, summary (lead), image, highlights, install, links (`showAddress: true`, kind word visible), description paragraphs under `About this project`, `Who it is for`, features under `What it does`, details `<dl>` (`Category`, `Tags`, `License`, `Last updated` as `<time>` with the given string, `Project ID`), relations (`Part of` → parent link or plain id text when unresolved; `Includes` → children links). Absent data → the section is not created. Image: `local` → `<img loading="lazy" decoding="async" alt="">` inside a figure that removes itself on `error`; `external` → `Open image` link; `text` → plain text. Copy: `navigator.clipboard.writeText` in try/catch; on failure select the command text; status text `Copied` / `Press Ctrl+C to copy`. The `<pre>` scrolls inside its own box (`overflow-x: auto`, focusable with `tabindex="0"`).

- [ ] **Step 1: Failing tests.** For every project in both data files, every present scalar field value (`name, tagline, summary, audience, status_note, category, license, install, updated, id`), every tag, every description paragraph, every link label and url, every highlight value/label and feature title/text is a substring of `projectView(...).node.textContent`; unknown status raw value appears; `acme-orphan` shows `no-such-project` as text and not as a link; `acme-bare` (4 keys) has no empty elements (same walker as Task 5); `acme-html` has no `a[href^="javascript"]`, no `<script>`, no `<img>`; with `navigator.clipboard` undefined, clicking Copy does not throw and sets the fallback status text.
- [ ] **Step 2:** Implement and style. **Step 3:** `npm test && npm run build`; visual check of `soup-cli`, `acme-long`, `acme-word`, `acme-i18n`, `acme-img`, `acme-bare` at three widths.
- [ ] **Step 4:** Commit `feat: project view showing every present field`.

---

### Task 7: Search and filters

**Files:** Create `src/components/filters.ts`; modify `src/views/home.ts`; extend CSS; test `tests/unit/filters.test.ts`.

**Produces:**

```ts
export interface FilterState { query: string; status: string | null; category: string | null }   // status = Status.key
export function matches(project: Project, state: FilterState): boolean
export function filtersBar(site: Site, onChange: (state: FilterState) => void): HTMLElement
```

Behaviour: search (`<input type="search">` with a visible label) matches case-insensitively over name, tagline, summary, audience, category, tags, status label; every whitespace-separated term must match. Status filter = toggle buttons, one per group, with counts (`aria-pressed`). Category = `<select>` shown only when `site.categories.length > 1`. Filtering only toggles `hidden` on cards and on groups left empty; all cards stay in the DOM and are visible on load. An `aria-live="polite"` line reports `Showing N of M projects`; zero matches shows `No projects match.` with a `Clear filters` button. Controls wrap (never scroll the page) at 360 px. State lives in memory for the session so returning from a project page restores it.

- [ ] **Step 1: Failing tests:** `matches` truth table (multi-term, case, tag hit, status key incl. unknown status, category, combined); DOM test: typing a query hides non-matching cards and empty groups, zero-match shows the message, `Clear filters` restores all; on load no card is `hidden` (40-project fixture built inline).
- [ ] **Step 2:** Implement. **Step 3:** `npm test && npm run build`. **Step 4:** Commit `feat: search and status/category filters`.

---

### Task 8: Gate replay suite

Can be built in parallel with Tasks 4–7 (black-box against `dist`); it must pass once they land.

**Files:** Create `playwright.config.ts`, `tests/gate/{server.ts,datasets.ts,gate.spec.ts}`; modify `package.json` (`"check": "npm run build && playwright test"`, devDependency `@playwright/test`).

**Produces:**

```ts
// server.ts — plain static server, no rewrites, no compression, 404 for unknown paths
export async function serveDist(siteJson: unknown): Promise<{ url: string; close(): Promise<void> }>
//   copies dist/ to a temp dir, overwrites site.json, listens on 127.0.0.1:<free port>
// datasets.ts
export const datasets: { name: 'public' | 'stress' | 'hostile-40' | 'one'; data: any }[]
```

`hostile-40`: generated deterministically — company `Zephyr Works` with a 60-char name variant, 40 projects mixing every awkward case from the stress file plus: HTML/`<script>`/`<img onerror>` in every text field, `javascript:`, `data:`, `vbscript:` and mixed-case ` JaVaScRiPt:` urls in project links, company links and `image`, a cross-origin `image` (`https://example.com/x.png`), a missing local image, 6000-char description, 170-char unbroken words in name/tagline/summary/install/tag/status/category/license, RTL-only project, 12 links / 6 highlights / 16 features, duplicate ids, numeric name, self-parent, parent cycle, unknown statuses, all four absent forms. Payloads set `document.title='XSS'` / `window.__xss=1`. `one`: a company with only `name` and a single project with only `id`, `name`, `status`.

For each dataset × viewport `360×800`, `768×1024`, `1440×900`:
- [ ] home: body text contains the company name and every project name (stringified as the model does); for non-public sets it contains none of `Soup`, `MePlay`, `trysoup` and neither does `document.title`.
- [ ] every unique routable id: `/#/projects/<id>` contains that project's name and summary (when present).
- [ ] no `pageerror`; no `console.error` except resource-load errors for data-image URLs; no failed or ≥400 response for any URL that is not a data image; every request URL starts with the server origin.
- [ ] `document.title !== 'XSS'`, `window.__xss` undefined; no `a[href]` whose protocol is outside http/https/mailto and the page's own `#` links; clicking the visible text of each unsafe link changes nothing.
- [ ] `document.documentElement.scrollWidth <= window.innerWidth` on home and every project page.
- [ ] visible text never matches `/\bnull\b|\bundefined\b/` (except where the dataset itself contains those words — the generator must not use them).
- [ ] no visible element with a border/background box and empty text and no media; no element with `text-overflow: ellipsis` or `-webkit-line-clamp` containing data text.
- [ ] sizes (once): sum of bytes of all responses for the home load excluding data images ≤ 1 500 000; `dist` ≤ 15 MB.
- [ ] keyboard smoke (public set, 1440): Tab from page start reaches skip link, a card link and the theme switch, each with a non-`none` outline or box-shadow.

- [ ] **Final step:** `npx playwright install chromium && npm run check` passes; fix app defects it finds (in the owning files). Commit `test: playwright replay of the automatic gate`.

---

### Task 9: Performance, accessibility, README, release artifact

**Files:** Create `scripts/lighthouse.mjs`, `README.md`; modify `package.json` (`"lighthouse"` script, devDependency `lighthouse`), anything Lighthouse flags.

- [ ] **Step 1:** `scripts/lighthouse.mjs`: serves `dist` (reuse `serveDist`), runs Lighthouse mobile preset (Chromium from Playwright via `chromium.executablePath()`) on `/` and `/#/projects/soup-cli`, for the public and stress data; prints Performance and Accessibility; exits non-zero below 95 / 100.
- [ ] **Step 2:** Run `npm run build && npm run lighthouse`; fix findings (contrast, names, heading order, CLS from late data render — reserve layout / keep shell stable, font preload, tap targets) until it passes.
- [ ] **Step 3:** `README.md`: one-command build (`npm ci && npm run build` → `dist/`; `npm run zip` → `dist.zip`), how to run `npm test`, `npm run check`, `npm run lighthouse`, a `Live copy:` line, project structure in ~8 lines, and notes ≤ 300 words: who it is designed for, main decisions (text-only rendering, literal field values, status-first grouping, no external requests), what would change next, what AI tools were used for. Count the words.
- [ ] **Step 4:** Full verification from a clean state: `rm -rf node_modules dist && npm ci && npm test && npm run check && npm run lighthouse && npm run zip && unzip -l dist.zip`. `grep -rnE "innerHTML|insertAdjacentHTML|outerHTML|document\.write" src` prints nothing. `grep -rniE "soup|meplay" src index.html` prints nothing.
- [ ] **Step 5:** Commit `docs: readme, lighthouse script and release packaging`.

Publishing (public GitHub repository, release `submission` with `dist.zip`) is done by the user; `gh` is not installed.
