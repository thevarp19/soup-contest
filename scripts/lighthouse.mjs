/*
 * Lighthouse, mobile preset (its defaults: phone emulation, simulated slow 4G and CPU),
 * against the built dist/ served the way the jury serves it: a plain static server on
 * 127.0.0.1 without compression. Each page is measured RUNS times and judged by the median.
 * Reports of every run are written to .lighthouse/.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import { launch } from "chrome-launcher";
import lighthouse from "lighthouse";
import { datasets } from "../tests/gate/datasets.ts";
import { serveDist } from "../tests/gate/server.ts";

const RUNS = Number(process.env.LIGHTHOUSE_RUNS) || 3;
const MIN_PERFORMANCE = 95;
const MIN_ACCESSIBILITY = 100;
const OUT = resolve(import.meta.dirname, "../.lighthouse");

/**
 * The home page and one project page of the public and the stress data must reach the
 * thresholds. The generated worst case (40 projects, every field at its limit) is only reported.
 * @type {{ set: string, project: boolean, gated: boolean }[]}
 */
const PLAN = [
  { set: "public", project: true, gated: true },
  { set: "stress", project: true, gated: true },
  { set: "hostile-40", project: false, gated: false },
];

/** @typedef {{ performance: number, accessibility: number, lcp: number, cls: number, tbt: number }} Scores */

/** @param {number[]} values */
function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] ?? NaN : ((sorted[mid - 1] ?? NaN) + (sorted[mid] ?? NaN)) / 2;
}

/** @param {unknown} value */
const text = (value) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");

/**
 * The first project in the file with an id and a name: the project page to measure.
 * @param {any} data
 * @returns {{ id: string, name: string } | undefined}
 */
function firstProject(data) {
  /** @type {any[]} */
  const projects = Array.isArray(data?.projects) ? data.projects : [];
  const project = projects.find((p) => text(p?.id) !== "" && text(p?.name) !== "");
  return project ? { id: text(project.id), name: text(project.name) } : undefined;
}

/**
 * Lighthouse reports scores, not what the page said, and it would score the "page not found" and
 * "content unavailable" views well too. So an address is opened once before it is measured:
 * its main heading must be the one the data calls for.
 * @param {import("@playwright/test").Browser} browser
 * @param {string} url
 * @param {string} heading
 */
async function assertShows(browser, url, heading) {
  const page = await browser.newPage();
  try {
    await page.goto(url);
    const shown = text(await page.locator("#main h1").innerText());
    if (shown !== heading) throw new Error(`${url} shows "${shown}", not "${heading}": the wrong view would be measured`);
  } finally {
    await page.close();
  }
}

/**
 * One Lighthouse run of one page; the report is saved as HTML and JSON.
 * Its warnings are printed, and a run that ended on another address than the one asked for is an error.
 * @param {string} url
 * @param {number} port
 * @param {string} name
 * @returns {Promise<Scores>}
 */
async function measure(url, port, name) {
  const result = await lighthouse(url, {
    port,
    logLevel: "error",
    output: ["html", "json"],
    onlyCategories: ["performance", "accessibility"],
  });
  if (!result) throw new Error(`Lighthouse returned nothing for ${url}`);
  const { lhr, report } = result;
  if (lhr.runtimeError) throw new Error(`${url}: ${lhr.runtimeError.message}`);
  const [html, json] = Array.isArray(report) ? report : [report];
  writeFileSync(resolve(OUT, `${name}.html`), html ?? "");
  writeFileSync(resolve(OUT, `${name}.json`), json ?? "");

  for (const warning of lhr.runWarnings ?? []) console.warn(`Lighthouse warning, ${name}: ${warning}`);
  if (lhr.finalDisplayedUrl !== url) throw new Error(`${url}: Lighthouse measured ${lhr.finalDisplayedUrl} instead`);

  const score = (/** @type {string} */ id) => Math.round((lhr.categories[id]?.score ?? 0) * 100);
  const value = (/** @type {string} */ id) => lhr.audits[id]?.numericValue ?? NaN;
  return {
    performance: score("performance"),
    accessibility: score("accessibility"),
    lcp: value("largest-contentful-paint"),
    cls: value("cumulative-layout-shift"),
    tbt: value("total-blocking-time"),
  };
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const chrome = await launch({
  chromePath: process.env.CHROME_PATH || chromium.executablePath(),
  chromeFlags: ["--headless=new", "--no-first-run"],
});
/** A second browser, only to look at each page before the first one measures it. */
const viewer = await chromium.launch();

/** @type {Record<string, string | number>[]} */
const table = [];
/** @type {string[]} */
const failures = [];

try {
  for (const { set, project, gated } of PLAN) {
    const dataset = datasets.find((d) => d.name === set);
    if (!dataset) throw new Error(`Unknown data set: ${set}`);
    const pages = [{ label: "home", path: "", heading: text(dataset.data?.company?.name) }];
    if (project) {
      const first = firstProject(dataset.data);
      if (!first) throw new Error(`The ${set} data has no project with an id and a name: there is no project page to measure`);
      pages.push({ label: `project ${first.id}`, path: `#/projects/${encodeURIComponent(first.id)}`, heading: first.name });
    }

    const served = await serveDist(dataset.data);
    try {
      for (const page of pages) {
        await assertShows(viewer, served.url + page.path, page.heading);
        /** @type {Scores[]} */
        const runs = [];
        for (let run = 1; run <= RUNS; run += 1) {
          const file = `${set}-${page.label.replace(/\W+/g, "-")}-run${run}`;
          runs.push(await measure(served.url + page.path, chrome.port, file));
        }
        const mid = (/** @type {keyof Scores} */ key) => median(runs.map((r) => r[key]));
        const performance = mid("performance");
        const accessibility = mid("accessibility");
        const passed = performance >= MIN_PERFORMANCE && accessibility >= MIN_ACCESSIBILITY;
        if (gated && !passed) failures.push(`${set} / ${page.label}`);
        table.push({
          Page: `${set} / ${page.label}`,
          Performance: performance,
          Accessibility: accessibility,
          "LCP, s": (mid("lcp") / 1000).toFixed(2),
          CLS: mid("cls").toFixed(3),
          "TBT, ms": Math.round(mid("tbt")),
          Result: gated ? (passed ? "pass" : "FAIL") : "not gated",
        });
      }
    } finally {
      await served.close();
    }
  }
} finally {
  chrome.kill();
  await viewer.close();
}

console.log(`Lighthouse ${RUNS > 1 ? `median of ${RUNS} runs` : "single run"}, mobile preset, uncompressed static server`);
console.table(table);
console.log(`Required on gated pages: Performance >= ${MIN_PERFORMANCE}, Accessibility >= ${MIN_ACCESSIBILITY}. Reports: .lighthouse/`);
if (failures.length > 0) {
  console.error(`Below the thresholds: ${failures.join("; ")}`);
  process.exitCode = 1;
}
