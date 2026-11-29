import { describe, expect, it } from 'vitest';
import { clear, h, text } from '../../src/dom';

describe('dom helpers', () => {
  it('never parses HTML', () => {
    const el = h('p', null, '<img src=x onerror=alert(1)>');
    expect(el.children).toHaveLength(0);
    expect(el.textContent).toBe('<img src=x onerror=alert(1)>');
  });
  it('skips undefined and false children, flattens arrays', () => {
    expect(h('div', null, undefined, false, 'a').childNodes).toHaveLength(1);
    expect(h('div', null, ['a', h('span')]).childNodes).toHaveLength(2);
  });
  it('applies props', () => {
    const fn = () => {};
    const el = h('a', { class: 'x', href: '#/', dataset: { k: 'v' }, aria: { label: 'L' }, attrs: { rel: 'noopener' }, tabIndex: -1, on: { click: fn } });
    expect(el.className).toBe('x');
    expect(el.getAttribute('href')).toBe('#/');
    expect(el.dataset.k).toBe('v');
    expect(el.getAttribute('aria-label')).toBe('L');
    expect(el.getAttribute('rel')).toBe('noopener');
    expect(el.getAttribute('tabindex')).toBe('-1');
  });
  it('text sets dir=auto and textContent', () => {
    const el = text('p', 'c', '<b>x</b>');
    expect(el.getAttribute('dir')).toBe('auto');
    expect(el.className).toBe('c');
    expect(el.children).toHaveLength(0);
  });
  it('clear removes children', () => {
    const el = h('div', null, 'a', h('b'));
    clear(el);
    expect(el.childNodes).toHaveLength(0);
  });
});
