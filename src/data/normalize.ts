import type { Company, Feature, Highlight, Project, Site, StatusGroup } from './types';
import { list, paragraphs, str } from './text';
import { resolveImage, toLink } from './url';
import { groupHeading, STATUS_ORDER, toStatus } from './status';

export class SiteDataError extends Error {}

type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const obj = (v: unknown): Raw => (isObj(v) ? v : {});
const compact = <T>(items: (T | undefined)[]): T[] => items.filter((x): x is T => x !== undefined);

// Optional fields are assigned unconditionally: an absent value is an undefined key (JSON drops it).
function setOpt<T extends object, K extends keyof T>(o: T, k: K, v: T[K] | undefined): void {
  o[k] = v as T[K];
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** An id is an address only if it can be written into one; half of a surrogate pair, for one, cannot. */
function encodable(id: string): boolean {
  try {
    encodeURIComponent(id);
    return true;
  } catch {
    return false;
  }
}

function toCompany(raw: unknown): Company {
  const c = obj(raw);
  const company: Company = {
    name: str(c.name) ?? 'Untitled',
    about: paragraphs(c.about),
    links: compact(list(c.links).map(toLink)),
  };
  setOpt(company, 'tagline', str(c.tagline));
  const email = str(obj(c.contact).email);
  if (email !== undefined) company.email = EMAIL.test(email) ? { text: email, href: `mailto:${email}` } : { text: email };
  return company;
}

function toHighlight(raw: unknown): Highlight | undefined {
  const r = obj(raw);
  const h: Highlight = {};
  setOpt(h, 'value', str(r.value));
  setOpt(h, 'label', str(r.label));
  return h.value === undefined && h.label === undefined ? undefined : h;
}

function toFeature(raw: unknown): Feature | undefined {
  const r = obj(raw);
  const f: Feature = {};
  setOpt(f, 'title', str(r.title));
  setOpt(f, 'text', str(r.text));
  return f.title === undefined && f.text === undefined ? undefined : f;
}

function toProject(raw: unknown, index: number, baseUrl: string): Project {
  const r = obj(raw);
  const id = str(r.id) ?? '';
  const p: Project = {
    key: `p${index}`,
    id,
    routable: id !== '' && encodable(id),
    name: str(r.name) ?? (id !== '' ? id : 'Untitled project'),
    status: toStatus(r.status, r.status_note),
    featured: r.featured === true,
    description: paragraphs(r.description),
    tags: [...new Set(compact(list(r.tags).map(str)))],
    links: compact(list(r.links).map(toLink)),
    highlights: compact(list(r.highlights).map(toHighlight)),
    features: compact(list(r.features).map(toFeature)),
    children: [],
  };
  for (const k of ['tagline', 'summary', 'audience', 'category', 'license', 'install', 'updated'] as const) {
    setOpt(p, k, str(r[k]));
  }
  setOpt(p, 'image', resolveImage(r.image, baseUrl));
  const parent = str(r.parent);
  if (parent !== undefined) p.parent = { id: parent };
  return p;
}

const time = (p: Project): number => {
  const t = p.updated === undefined ? NaN : Date.parse(p.updated);
  return Number.isNaN(t) ? -Infinity : t;
};

function compare(a: Project, b: Project): number {
  if (a.featured !== b.featured) return a.featured ? -1 : 1;
  const ta = time(a), tb = time(b);
  if (ta !== tb) return ta > tb ? -1 : 1;
  return a.name.localeCompare(b.name);
}

function buildGroups(projects: Project[]): StatusGroup[] {
  const byKey = new Map<string, StatusGroup>();
  for (const p of projects) {
    let g = byKey.get(p.status.key);
    if (!g) {
      g = { key: p.status.key, kind: p.status.kind, label: p.status.label, heading: groupHeading(p.status), projects: [] };
      byKey.set(p.status.key, g);
    }
    g.projects.push(p);
  }
  const groups = [...byKey.values()];
  for (const g of groups) g.projects.sort(compare);
  // Stable sort: known kinds in pinned order, unknown ones after in first-seen order.
  return groups.sort((a, b) => STATUS_ORDER.indexOf(a.kind) - STATUS_ORDER.indexOf(b.kind));
}

export function normalizeSite(raw: unknown, baseUrl: string): Site {
  if (!isObj(raw)) throw new SiteDataError('site data is not an object');
  const projects = list(raw.projects).map((p, i) => toProject(p, i, baseUrl));

  const byId = new Map<string, Project>();
  for (const p of projects) {
    if (p.routable && !byId.has(p.id)) byId.set(p.id, p);
    else p.routable = false;
  }

  for (const p of projects) {
    if (!p.parent || p.parent.id === p.id) continue;
    const parent = byId.get(p.parent.id);
    if (!parent) continue;
    p.parent.project = parent;
    parent.children.push(p);
  }

  const categories = [...new Set(compact(projects.map((p) => p.category)))].sort((a, b) => a.localeCompare(b));
  return { company: toCompany(raw.company), projects, groups: buildGroups(projects), byId, categories };
}
