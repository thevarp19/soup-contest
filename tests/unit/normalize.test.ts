import { describe, expect, it } from 'vitest';
import { normalizeSite, SiteDataError } from '../../src/data/normalize';
import stressRaw from '../fixtures/site.stress.json?raw';
import realRaw from '../../public/site.json?raw';
import type { Project, Site } from '../../src/data/types';

const BASE = 'http://127.0.0.1:8000/site.json';
const stressJson = JSON.parse(stressRaw);
const realJson = JSON.parse(realRaw);

// The model has cycles (parent/children) and a Map. Repeated objects (always Projects) become a
// `ref:<key>` string so arrays never contain null; the Map is dropped.
function replacerDroppingCycles() {
  const seen = new WeakSet<object>();
  return (_k: string, v: unknown) => {
    if (v instanceof Map) return undefined;
    if (v && typeof v === 'object') {
      if (seen.has(v)) return `ref:${(v as { key: string }).key}`;
      seen.add(v);
    }
    return v;
  };
}
const idOf = (s: Site) => (id: string): Project => {
  const p = s.projects.find((x) => x.id === id);
  if (!p) throw new Error(`missing ${id}`);
  return p;
};
const mk = (projects: unknown[]) => normalizeSite({ company: { name: 'X' }, projects }, BASE);

describe('normalizeSite with fixtures', () => {
  const stress = normalizeSite(stressJson, BASE);
  const byId = idOf(stress);

  it('keeps every entry and produces a clean model', () => {
    expect(stress.projects).toHaveLength(stressJson.projects.length);
    expect(new Set(stress.projects.map((p) => p.key)).size).toBe(stress.projects.length);
    expect(JSON.stringify(stress, replacerDroppingCycles())).not.toMatch(/\bnull\b|undefined/);
  });
  it('keeps the image value as given beside the address it resolves to', () => {
    expect(byId('acme-img').image).toEqual(
      { kind: 'local', src: 'http://127.0.0.1:8000/images/does-not-exist.png', raw: 'images/does-not-exist.png' });
    expect(idOf(normalizeSite(realJson, BASE))('soup-wall').image).toEqual(
      { kind: 'local', src: 'http://127.0.0.1:8000/images/soup-wall-mark.svg', raw: 'images/soup-wall-mark.svg' });
    const [external, text, none] = mk([
      { id: 'a', image: ' //cdn.example/a.png ' }, { id: 'b', image: 'ftp://files.example/a.png' }, { id: 'c', image: null },
    ]).projects;
    expect(external!.image).toEqual({ kind: 'external', href: 'http://cdn.example/a.png', raw: '//cdn.example/a.png' });
    expect(text!.image).toEqual({ kind: 'text', text: 'ftp://files.example/a.png' });
    expect(none!.image).toBeUndefined();
  });
  it('resolves parents and children', () => {
    expect(byId('acme-orphan').parent).toEqual({ id: 'no-such-project' });
    expect(byId('acme-01').children.map((p) => p.id)).toContain('acme-child');
    expect(byId('acme-child').parent?.project).toBe(byId('acme-01'));
  });
  it('shows unknown status as given and html untouched', () => {
    expect(byId('acme-status').status).toMatchObject({ kind: 'other', label: 'sunset_2027', key: 'sunset_2027' });
    expect(byId('acme-html').name).toBe('<b>Not bold</b> & <i>not italic</i>');
    expect(byId('acme-html').links[0]?.href).toBeUndefined();
  });
  it('groups in pinned order with headings', () => {
    expect(stress.groups.map((g) => g.kind)).toEqual(['released', 'beta', 'in_development', 'archived', 'other']);
    expect(stress.groups.map((g) => g.heading)).toEqual([
      'Available now', 'In beta — try it early', 'In development — not ready yet', 'Archived — no longer maintained', 'sunset_2027',
    ]);
    expect(stress.groups.reduce((n, g) => n + g.projects.length, 0)).toBe(stress.projects.length);
  });
  it('gives each status its words once: on a badge, over its group and after a count', () => {
    expect(stress.groups.map((g) => [g.label, g.heading, g.counted])).toEqual([
      ['Available now', 'Available now', 'available now'],
      ['Beta', 'In beta — try it early', 'in beta'],
      ['In development', 'In development — not ready yet', 'in development'],
      ['Archived', 'Archived — no longer maintained', 'archived'],
      ['sunset_2027', 'sunset_2027', 'sunset_2027'],
    ]);
    // A status named like something every object has is still an unknown one.
    for (const status of ['constructor', 'toString', '__proto__', 'Released']) {
      expect(mk([{ id: 'a', status }]).groups[0]).toMatchObject({ kind: 'other', label: status, heading: status, counted: status });
    }
  });
  it('real data normalizes', () => {
    const real = normalizeSite(realJson, BASE);
    expect(real.projects).toHaveLength(realJson.projects.length);
    expect(real.company.name).toBe(realJson.company.name);
    expect(real.company.email).toEqual({ text: realJson.company.contact.email, href: `mailto:${realJson.company.contact.email}` });
  });
});

describe('normalizeSite robustness', () => {
  it('four absent forms are equal', () => {
    for (const v of [undefined, null, '', '   ', []])
      expect(mk([{ id: 'a', name: 'A', status: 'beta', tagline: v, tags: v, links: v }])[('projects')][0]).toMatchObject({ tagline: undefined, tags: [], links: [] });
  });
  it('never throws on hostile objects, throws SiteDataError otherwise', () => {
    for (const raw of [{}, { company: 'x' }, { company: {}, projects: 'nope' }, { projects: [null, 5, 'x', {}] }])
      expect(() => normalizeSite(raw, BASE)).not.toThrow();
    for (const raw of [null, [], 'x', 7]) expect(() => normalizeSite(raw, BASE)).toThrow(SiteDataError);
    expect(normalizeSite({ company: { name: 'X' } }, BASE).projects).toEqual([]);
    const s = normalizeSite({ projects: [null, 5, 'x', {}] }, BASE);
    expect(s.company.name).toBe('Untitled');
    expect(s.projects.map((p) => [p.name, p.routable])).toEqual(Array(4).fill(['Untitled project', false]));
  });
  it('handles duplicates and odd types', () => {
    const dup = mk([{ id: 'a', name: 'One', status: 'beta' }, { id: 'a', name: 'Two', status: 'beta' }, { id: 7, name: 9, status: true }]);
    expect(dup.projects.map((p) => [p.name, p.routable])).toEqual(expect.arrayContaining([['One', true], ['Two', false], ['9', true]]));
    expect(dup.byId.get('a')!.name).toBe('One');
    expect(dup.byId.get('7')!.status).toMatchObject({ kind: 'other', label: 'true' });
  });
  it('keeps the status value as given beside the words it is shown in', () => {
    const statuses = mk([{ id: 'a', status: 'in_development' }, { id: 'b', status: ' sunset_2027 ' }, { id: 'c', status: 0 }, { id: 'd' }, { id: 'e', status: ' ' }])
      .projects.map((p) => p.status);
    expect(statuses[0]).toEqual({ kind: 'in_development', key: 'in_development', label: 'In development', raw: 'in_development' });
    expect(statuses[1]).toEqual({ kind: 'other', key: 'sunset_2027', label: 'sunset_2027', raw: 'sunset_2027' });
    expect(statuses[2]).toEqual({ kind: 'other', key: '0', label: '0', raw: '0' });
    expect(statuses[3]).toEqual({ kind: 'other', key: 'Status unknown', label: 'Status unknown' });
    expect(statuses[4]).toEqual(statuses[3]);
  });

  it('name falls back to id; missing status is unknown', () => {
    const [p] = mk([{ id: 'only-id' }]).projects;
    expect(p).toMatchObject({ name: 'only-id', routable: true });
    expect(p!.status).toMatchObject({ kind: 'other', label: 'Status unknown' });
  });
  it('de-duplicates tags and drops empty list items', () => {
    const [p] = mk([{ id: 'a', tags: ['x', ' x ', 'y', 'x', '', null, 3], highlights: [{}, { value: 5 }, { label: 'L' }, null],
      features: [{}, { title: 'T' }, { text: 'B' }], links: [{}, { label: 'No url' }] }]).projects;
    expect(p!.tags).toEqual(['x', 'y', '3']);
    expect(p!.highlights).toEqual([{ value: '5' }, { label: 'L' }]);
    expect(p!.features).toEqual([{ title: 'T' }, { text: 'B' }]);
    expect(p!.links).toHaveLength(1);
  });
  it('treats self-parent as unknown parent and survives cycles', () => {
    const s = mk([{ id: 'a', parent: 'a' }, { id: 'b', parent: 'c' }, { id: 'c', parent: 'b' }]);
    const get = idOf(s);
    expect(get('a').parent).toEqual({ id: 'a' });
    expect(get('a').children).toEqual([]);
    expect(get('b').parent?.project).toBe(get('c'));
    expect(get('c').parent?.project).toBe(get('b'));
    expect(() => JSON.stringify(s, replacerDroppingCycles())).not.toThrow();
  });
  it('sorts inside a group: featured, updated desc (bad last), name', () => {
    const s = mk([
      { id: 'n1', name: 'Zed', status: 'beta', updated: '2024-01-01' },
      { id: 'n2', name: 'Bad', status: 'beta', updated: 'someday' },
      { id: 'n3', name: 'Alpha', status: 'beta', updated: '2024-01-01' },
      { id: 'n4', name: 'New', status: 'beta', updated: '2025-06-01' },
      { id: 'n5', name: 'Star', status: 'beta', featured: true, updated: '2020-01-01' },
      { id: 'n6', name: 'None', status: 'beta' },
    ]);
    expect(s.groups[0]!.projects.map((p) => p.id)).toEqual(['n5', 'n4', 'n3', 'n1', 'n2', 'n6']);
  });
  it('each unknown status is its own group in first-seen order; categories sorted unique', () => {
    const s = mk([
      { id: 'a', status: 'zeta', category: 'b' }, { id: 'b', status: 'alpha', category: 'a' },
      { id: 'c', status: 'zeta', category: 'b' }, { id: 'd', status: 'archived' }, { id: 'e' },
    ]);
    expect(s.groups.map((g) => g.heading)).toEqual(['Archived — no longer maintained', 'zeta', 'alpha', 'Status unknown']);
    expect(s.categories).toEqual(['a', 'b']);
  });
  it('email href only for address-like strings', () => {
    const e = (email: unknown) => normalizeSite({ company: { name: 'X', contact: { email } } }, BASE).company.email;
    expect(e('a@b.co')).toEqual({ text: 'a@b.co', href: 'mailto:a@b.co' });
    expect(e('call me')).toEqual({ text: 'call me' });
    expect(e('a b@c.d')).toEqual({ text: 'a b@c.d' });
    expect(e('')).toBeUndefined();
  });
});

describe('ids that cannot be an address', () => {
  // A lone surrogate cannot be percent-encoded: encodeURIComponent throws on it.
  const LONE = 'bad\ud800id';

  it('a project whose id cannot be written into an address is kept, without a page of its own', () => {
    const s = mk([{ id: LONE, name: 'Lone' }, { id: 'fine', name: 'Fine', parent: LONE }]);
    expect(s.projects.map((p) => [p.name, p.routable])).toEqual([['Lone', false], ['Fine', true]]);
    expect([...s.byId.keys()]).toEqual(['fine']);
    expect(s.projects[1]!.parent).toEqual({ id: LONE });
    expect(s.projects[0]!.children).toEqual([]);
  });

  it('every other id is an address, whatever its characters', () => {
    const ids = ['50%', 'a%20b', 'a/b', '#/', '<b>id</b>', 'Case', 'case', '🍲'];
    const s = mk([...ids, '  padded  '].map((id) => ({ id })));
    expect(s.projects.every((p) => p.routable)).toBe(true);
    expect([...s.byId.keys()]).toEqual([...ids, 'padded']);
  });
});
