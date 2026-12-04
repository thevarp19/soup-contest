# The new trysoup.dev

An entry for the "new trysoup.dev" contest task: a static site that presents a company and all
of its projects. Every text about the company and the projects is read from `./site.json` when
the page opens; the code holds only interface words.

## Quick start

Needs Node.js 22.22.2+, 24.15+ or 26+ (the range the build and test tools declare).

```sh
npm ci && npm run build                                  # builds dist/ (index.html at its root)
npm run zip                                              # packs dist/ into dist.zip (uses the zip command)
python3 -m http.server -d dist --bind 127.0.0.1 8080     # preview: http://127.0.0.1:8080/
```

Any plain static file server works; nothing is rewritten or compressed. Routes are hash routes:
`/#/` and `/#/projects/<id>`.

To try other data, replace `dist/site.json` and reload:

```sh
cp tests/fixtures/site.stress.json dist/site.json
```

## Checks

```sh
npm test                                # unit tests
npx playwright install chromium         # once
npm run check                           # build + gate replay
npx playwright install firefox webkit   # once
npm run check:browsers                  # the same replay in Firefox and WebKit (Safari's engine)
npm run lighthouse                      # after a build
```

- `npm test` — Vitest in jsdom: normalising awkward data, link safety, ordering, and that each
  view shows every field and never an empty box, `null` or `undefined`.
- `npm run check` — builds, then Playwright (Chromium) replays the contest's automatic gate
  against `dist/` on a plain static server at 360, 768 and 1440 px, with the public data, the
  stress data, a generated hostile set of 40 projects, a set of ids the brief rules out
  (`50%`, `a/b`, `<b>id</b>` ...) and a single-project set: names and summaries present, every
  field of the file on its project page, no errors, no request outside 127.0.0.1, inert HTML
  and `javascript:` links, no horizontal scroll, no overlapping, clipped or empty elements,
  size limits. Each check is also run against a page with that defect planted in it.
- `npm run check:browsers` — the same suite in Firefox and WebKit, for the brief's "current Chrome,
  Firefox and Safari".
- `npm run lighthouse` — Lighthouse, mobile preset, on the home page and one project page of
  the public and the stress data; prints the median of three runs and fails below
  95 Performance or 100 Accessibility. Reports go to `.lighthouse/`.

## Project structure

```
index.html         neutral shell: no company text, theme applied before first paint
public/            site.json and images/ (copied into dist/ as they are), favicon, font licences
src/main.ts        boot: load the data, build the page frame, start the router
src/data/          the only place raw JSON is read: fetch, normalise, link safety, statuses
src/router.ts      hash routes; src/render.ts picks the view and never throws
src/reveal.ts      scrolling and focus: jumps to a section, the reader's place on the home page
src/views/         home, project, not-found, load-error
src/components/    project card, status badge, filters, link list, install block, header, footer
src/dom.ts         element helper; data enters the DOM only as text nodes and vetted attributes
                   (no innerHTML anywhere)
src/styles/        tokens (light and dark), fonts, base, layout; components/ has one sheet per
                   group of components (card, home, filters, project ...)
tests/unit/        Vitest tests
tests/gate/        Playwright suite: the gate replay (gate.spec), each check against a planted
                   defect (planted.spec), dark theme, motion and keyboard (extras.spec), the
                   in-page audit, the static server and the data sets
tests/fixtures/    site.stress.json, the awkward data of the contest kit
scripts/           zip.mjs, lighthouse.mjs
docs/superpowers/  design spec and implementation plan
```

Views and components receive only the normalised model; they never see raw JSON.

## Fonts

Geist, the face of the company's own site, under the SIL Open Font License 1.1, self-hosted from the
`@fontsource-variable/geist` package. The licence text ships in `dist/licenses/`.

## Notes

**Who it is for.** A reader who does not work in IT and gives the page ten seconds. After the
first screen they should know what the company is; after the home page, what each project
does, who it is for and whether it can be used today. The data can be any company, with
awkward or hostile values.

**Main decisions.**

- Vite and TypeScript, no framework: two views do not need one.
- Raw JSON is normalised in one layer; views get a clean model.
- Data reaches the DOM only as text and vetted attributes, never through `innerHTML`; only
  http, https and mailto links are clickable.
- The first screen names the company and lists its projects with their status, so "what is
  it, what can I use today" is answered before any scroll. Below, projects are grouped by
  status under plain-words headings.
- The look follows the current site: near-black, bone and terracotta, Geist.
- A project page shows every present field with its literal value.
- No request leaves the page origin; images on other sites are shown as links.
- A Playwright suite replays the contest gate, also on hostile data.

**What next.** Test on real Safari and iOS devices (the suite runs WebKit); remove the layout
shift when a project's image file is missing; add a filter by tag; try it with a screen reader
and with readers outside IT.

**AI tools.** I built the site by directing Claude Code, Anthropic's coding agent. I set the
requirements and made the product and design decisions: the stack, a look built on the
current site's own, and a review of screenshots at each stage.
Claude agents wrote the spec, plan, code and tests; one implemented each task, another
reviewed it. The process documents are in
`docs/superpowers/`.
