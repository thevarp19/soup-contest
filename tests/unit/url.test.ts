import { describe, expect, it } from 'vitest';
import { resolveImage, safeHref, toLink } from '../../src/data/url';

const BASE = 'http://127.0.0.1:8000/site.json';

describe('safeHref', () => {
  it('accepts only http, https and mailto', () => {
    expect(safeHref('https://a.example/x')).toBe('https://a.example/x');
    expect(safeHref('mailto:a@b.co')).toBe('mailto:a@b.co');
    expect(safeHref('  http://a.example  ')).toBe('http://a.example');
  });
  it('rejects everything else', () => {
    for (const bad of ['javascript:alert(1)', ' JaVaScRiPt:alert(1)', 'data:text/html,x', 'vbscript:x', '/relative', 'ftp://x', '', null, 42, {}])
      expect(safeHref(bad)).toBeUndefined();
  });
});

describe('toLink', () => {
  it('keeps unsafe urls as plain address', () => {
    const l = toLink({ kind: 'site', label: 'javascript link', url: "javascript:document.title='XSS'" });
    expect(l).toMatchObject({ label: 'javascript link', href: undefined, address: "javascript:document.title='XSS'" });
    expect(l?.href).toBeUndefined();
  });
  it('maps kind labels and falls back label to kindLabel', () => {
    expect(toLink({ url: 'https://a.example' })).toMatchObject({ kind: '', kindLabel: 'Link', label: 'Link' });
    expect(toLink({ kind: '  ', url: 'https://a.example' })).toMatchObject({ kind: '', kindLabel: 'Link', label: 'Link' });
    expect(toLink({ kind: 'github', url: 'https://a.example' })).toMatchObject({ kindLabel: 'GitHub', label: 'GitHub' });
    expect(toLink({ kind: 'docs', label: 'Read', url: 'https://a.example/d' })).toMatchObject({
      kindLabel: 'Docs', label: 'Read', href: 'https://a.example/d', address: 'https://a.example/d',
    });
  });
  it('shows a kind outside the eight of the brief as given, trimmed', () => {
    expect(toLink({ kind: 'weird', url: 'https://a.example' })).toMatchObject({ kind: 'weird', kindLabel: 'weird', label: 'weird' });
    expect(toLink({ kind: '  Release Notes ', label: 'Notes', url: 'https://a.example' })).toMatchObject({ kindLabel: 'Release Notes', label: 'Notes' });
    expect(toLink({ kind: 7, label: 'Seven' })).toMatchObject({ kindLabel: '7' });
    // Names every object has are not kinds of the brief, and the eight are matched whatever their case.
    for (const kind of ['constructor', 'toString', '__proto__']) expect(toLink({ kind, label: 'L' })).toMatchObject({ kindLabel: kind });
    expect(toLink({ kind: 'SITE', label: 'L' })).toMatchObject({ kindLabel: 'Website' });
  });

  it('label without url has no address; empty link is dropped', () => {
    const l = toLink({ kind: 'site', label: 'Only label' });
    expect(l).toMatchObject({ label: 'Only label' });
    expect(l?.address).toBeUndefined();
    expect(l?.href).toBeUndefined();
    for (const v of [{}, null, 'x', 5, [], { kind: 'site' }]) expect(toLink(v)).toBeUndefined();
  });
});

describe('resolveImage', () => {
  it('classifies local, external and text', () => {
    expect(resolveImage('images/a.png', BASE)).toEqual({ kind: 'local', src: 'http://127.0.0.1:8000/images/a.png', raw: 'images/a.png' });
    expect(resolveImage('https://cdn.example/a.png', BASE)).toEqual({ kind: 'external', href: 'https://cdn.example/a.png', raw: 'https://cdn.example/a.png' });
    expect(resolveImage('javascript:x', BASE)).toEqual({ kind: 'text', text: 'javascript:x' });
    expect(resolveImage('data:image/png;base64,AAAA', BASE)).toMatchObject({ kind: 'text' });
  });
  it('keeps the string as given, trimmed, next to the address it resolves to', () => {
    expect(resolveImage('  ./images/../images/a b.png ', BASE)).toEqual(
      { kind: 'local', src: 'http://127.0.0.1:8000/images/a%20b.png', raw: './images/../images/a b.png' });
    expect(resolveImage('//cdn.example/a.png', BASE)).toEqual(
      { kind: 'external', href: 'http://cdn.example/a.png', raw: '//cdn.example/a.png' });
    expect(resolveImage('HTTPS://CDN.example/a.png', BASE)).toEqual(
      { kind: 'external', href: 'https://cdn.example/a.png', raw: 'HTTPS://CDN.example/a.png' });
  });
  it('absent values give undefined', () => {
    for (const v of [undefined, null, '', '  ', 3, {}]) expect(resolveImage(v, BASE)).toBeUndefined();
  });
});
