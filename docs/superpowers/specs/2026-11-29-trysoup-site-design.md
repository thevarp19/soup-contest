# The new trysoup.dev — design

> A process document, written before implementation. Where it differs from the code or the
> README, the code and the README are authoritative; the differences known at the end are
> listed under "Changed during the build" at the bottom.

Date: 2026-11-29. Source of truth for requirements: `frontend-brief-en.pdf` (repo root).
Kit: `frontend-kit/` (`site.json`, `site.stress.json`, `images/`).

## Intent

A contest submission (selection for an internship at Soup, deadline 2026-12-06 21:00 UTC+5).
Build a static site that presents a company and all of its projects so that a reader who
does not work in IT understands, within 10 seconds of the first screen, what the company
is, and after the home page can say for every project what it does, who it is for and
whether it can be used today.

All company/project content is read at runtime from `./site.json`. The jury replaces that
file with unseen data (another company, up to 40 projects, hostile and awkward values).

## Goals, in priority order

1. Pass every check of the automatic gate (brief 4.1). Failing one removes the submission.
2. Clarity (30 pts) and Design (25 pts): looks like the site of a serious product company
   with any data set, at 360, 768 and 1440 px.
3. Robustness (15): no cut-off text, no overlaps, no empty boxes, every field shown.
4. Lighthouse mobile Performance + Accessibility (15), home and a project page.
5. Code quality (10): small, readable, well-structured repository; build from README.
6. Extras (5), all five items of brief 1.3.

## Non-goals

- No SSR, CMS, i18n of interface words, analytics, service worker or backend.
- No pixel-level reuse of the current trysoup.dev.

## Anti-goals (failure even if it works)

- Any text about the company or a project hardcoded in source, HTML, `<title>` or meta.
  Only interface words live in code.
- Any network request outside the page origin at load time (fonts, scripts, images).
- `innerHTML` (or equivalent) fed with data, anywhere.
- Text truncated with no way to read it (no line clamps, no ellipsis on data).
- The literal words `null` / `undefined`, or an empty labelled box, on screen.

## Approaches considered

1. **Vite + TypeScript, no framework — chosen by the user.** DOM is built with
   `createElement` / `textContent`, so data can never become markup. Bundle is tens of KB,
   which is the best Lighthouse position. Costs: a small hand-written render helper and
   hash router.
2. Vite + React. Familiar component model, +~45 KB gzip (~140 KB uncompressed; the jury's
   server does not compress) for two screens. No benefit here.
3. Next.js static export. Works, but content cannot be prerendered (data is swapped after
   build) and hash routes bypass its router; ~300 KB of unused runtime.

## Decided

- Stack: Vite + TypeScript, no UI framework. Plain CSS with custom properties.
- Two views behind a hash router: home `#/` and project `#/projects/<id>` (a separate
  view, not an expanded card).
- Interface language: English (the data is English).

## Architecture

```
index.html          neutral shell: no company text, generic <title>, theme bootstrap
public/site.json    copy of kit site.json   } copied verbatim into dist/
public/images/      copy of kit images/     }
src/
  main.ts           boot: load data -> start router
  data/             fetch + normalize site.json into a clean model (the only place
                    that touches raw JSON); url safety; status catalogue; sorting
  router.ts         hash routing, focus + scroll handling, document.title
  views/            home, project, not-found, load-error
  components/       project card, status badge, link list, highlights, features,
                    install block, filters toolbar, theme switch, header, footer
  dom.ts            tiny typed element helper (text-only children)
  styles/           tokens (light/dark), base, components
tests/              unit tests for data/; browser gate script
```

Rule: views and components receive only the normalized model. They never see raw JSON
and never test for `null`.

### Data layer

- `fetch("./site.json")` (relative). Vite `base: "./"` so the build also works under a
  sub-path (GitHub Pages). `<link rel="preload" as="fetch">` for the JSON.
- Normalization: missing, `null`, `""`, whitespace-only and `[]` all become "absent".
  Wrong types (number where string expected, object where list expected) are coerced or
  dropped, never thrown on. Unknown fields ignored. List items missing their required
  parts are dropped (a link with no usable label *and* no url; a highlight with neither
  value nor label; a feature with neither title nor text). Tags de-duplicated.
- **A project entry is never discarded** *(my call — gate check 2 needs every name on
  home)*. Home renders one card per array entry. `name`, `id`, `status` of a wrong type
  are stringified. With duplicate ids every card stays on home and the route resolves to
  the first; an entry whose id is unusable gets a card without a link to a page.
- **Literal over polished for field values** *(my call — the robustness checker may match
  text)*. On the project page every present value is visible as text in its given form:
  `updated` is shown as the given string inside `<time>` (no locale reformatting); each
  link shows its label, its kind as a word, and its host/address as text; `id` appears in
  a details list. Only the four known statuses are relabelled, as the brief allows.
- URL safety: a link is clickable only if `new URL(url)` parses and the protocol is
  `http:`, `https:` or `mailto:`. Anything else (`javascript:`, `data:`, relative,
  garbage) renders as plain text: its label, followed by the raw url as text. External
  links get `rel="noopener noreferrer"`.
- `company.contact.email`: rendered as a `mailto:` link when it looks like an address,
  otherwise as text.
- Images: `image` is resolved relative to `site.json`. Same-origin images load lazily with
  `onerror` removing the whole figure (no broken icon, no empty box). **Cross-origin image
  URLs are not auto-loaded** (gate check 5 forbids requests outside 127.0.0.1); they are
  shown as an "Open image" link instead. *(my call)*
- Statuses: `released` → "Available now", `beta` → "Beta", `in_development` →
  "In development", `archived` → "Archived"; any other value is shown exactly as given
  with a neutral style. Status is conveyed by text + icon + colour, never colour alone.
- `parent`: resolved to a project if the id exists (link both ways: "Part of …" and
  "Includes …"). An id that does not exist is shown as plain text on the project page and
  omitted from cards. Self-parent and cycles must not loop.
- `updated`: shown as given; parsed only for sorting.
- Ordering (the file order is meaningless): groups by status in the order above, unknown
  statuses after archived; inside a group featured first, then newest `updated`, then name.

### Home view

1. Header: company name (text wordmark from data), nav anchors, theme switch.
2. Hero: company name, `tagline` as the main statement, first paragraph of `about` as
   support, a status summary line built from counts ("N available now · N in beta …")
   that links to the groups. Must make sense with only `company.name` present.
3. Projects: toolbar (search, status filter, category filter), then one section per status
   group with a plain-words heading. Every project is rendered as a card without any
   click: name, status badge (+ `status_note`), tagline, full summary, audience
   ("For: …"), category, parent hint, link to its page. Featured cards are larger/wider.
   Children are not nested under parents; the relation is a text link.
4. About: full `about` (paragraphs split on blank lines), contact email, company links.
5. Footer.

All 1–40 projects are in the DOM on load. Filters only hide; an empty result shows a
message and a reset. Layout must look intentional with 1 project and with 40.

### Project view

Shows every field of brief 2.1 that is present: name, status + note, tagline, summary,
image, highlights, install command with copy button, links (icon per kind, plain link for
unknown kinds), description (paragraphs), audience, features, category, tags, license,
updated, parent and children, featured marker. Sections with no data are not rendered at
all. Back link to the home list. Unknown id → not-found view with a way home.

### Cross-cutting

- Text: every data string goes through `textContent`; `dir="auto"` on data text blocks
  for RTL; `overflow-wrap: anywhere` and `min-width: 0` everywhere data lands, so a
  170-character unbroken word wraps instead of widening the page. Install commands wrap or
  scroll inside their own box, never the page.
- Fonts: self-hosted woff2 inside `dist`, openly licensed (OFL), at most two families,
  Latin + Cyrillic subsets, `font-display: swap`; system fallbacks for other scripts.
- Theme: light and dark token sets; follows `prefers-color-scheme`; switch stored in
  `localStorage` (guarded); applied before first paint to avoid a flash.
- Motion: small, purposeful transitions; all disabled under `prefers-reduced-motion`.
- Accessibility: landmarks, one `h1` per view, skip link, visible focus ring, focus moved
  to the view heading on route change, `aria-live` for copy/filter feedback, WCAG AA
  contrast in both themes, hit targets ≥ 44 px on touch.
- Failure states: `site.json` missing/invalid → a calm error view, no uncaught exception.
- Budget: first load of home ≤ 1500 KB uncompressed is the hard limit; target ≤ 250 KB
  including fonts. Whole `dist` ≤ 15 MB.
- Visual direction: left to the builder (use the frontend-design skill). Constraints:
  serious product company, calm and editorial, generous spacing, strong type hierarchy,
  brand-neutral (the company changes with the data, so no Soup-specific imagery/colour
  story), decorative graphics only as inline SVG/CSS.

## Verification

- Unit tests (Vitest) for normalization, URL safety, ordering, parent resolution.
- `npm run check`: builds, serves `dist` with a plain static server, and with Playwright
  (Chromium) replays the gate for each data set — kit `site.json`, `site.stress.json`, and
  a generated 40-project hostile set — at 360×800, 768×1024, 1440×900: company and every
  project name on home; name + summary on every `#/projects/<id>`; no console/page errors
  (the 404 of a missing image *from the data* is the one exemption: gate check 4 covers
  only files of the build);
  no failed build-file requests; no request outside 127.0.0.1; no horizontal scroll;
  `document.title` unchanged by XSS payloads; no "null"/"undefined" text; nothing from the
  public data left when another set is loaded; size limits.
- Lighthouse mobile on home and one project page; target ≥ 95 Performance and 100
  Accessibility.

## Deliverables

- `npm ci && npm run build` produces `dist/`; `npm run zip` produces `dist.zip` with
  `index.html` at the archive root.
- README: build command, live link placeholder, notes ≤ 300 words (audience, decisions,
  what next, AI use).
- Publishing the GitHub repository and the `submission` release is done with the user's
  account.

## Left to the builder

Exact visual design, fonts, icon set, interface wording, CSS organisation, helper APIs,
test tooling details.

## Changed during the build

- Featured cards are emphasised (accent border, larger title) rather than wider: every card
  is a full-width row.
- The accent is terracotta, the one thing taken from the current site.
- The image value is shown in Details; the figure is removed when the file fails to load,
  and the image is not loaded lazily.
- The install command wraps instead of scrolling.
- A press anywhere on a card opens the project through a click handler, not a stretched link.
- Details also gives the raw `parent`, `status`, `image` and `id` values as rows.
- The filter bar appears from 4 projects.
- No visually hidden text anywhere.
