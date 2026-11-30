import { describe, expect, it } from 'vitest';
import { has, list, paragraphs, str } from '../../src/data/text';

describe('text helpers', () => {
  it('str trims strings and stringifies numbers/booleans', () => {
    expect(str('  hi  ')).toBe('hi');
    expect(str(9)).toBe('9');
    expect(str(0)).toBe('0');
    expect(str(true)).toBe('true');
    expect(str(false)).toBe('false');
  });
  it('str maps empty and non-scalar values to undefined', () => {
    for (const v of [undefined, null, '', '   ', {}, [], ['a']]) expect(str(v)).toBeUndefined();
  });
  it('has finds only the keys an object holds itself', () => {
    const words = { beta: 'Beta' };
    expect(has(words, 'beta')).toBe(true);
    for (const key of ['released', 'constructor', 'toString', '__proto__', 'hasOwnProperty']) expect(has(words, key)).toBe(false);
  });
  it('list returns arrays and [] for everything else', () => {
    expect(list([1, 2])).toEqual([1, 2]);
    for (const v of [undefined, null, 'x', 5, {}]) expect(list(v)).toEqual([]);
  });
  it('paragraphs splits on blank lines, trims, drops empties', () => {
    expect(paragraphs('a\nb\n\n  \n c \r\n\r\nd')).toEqual(['a\nb', 'c', 'd']);
    expect(paragraphs('   ')).toEqual([]);
    expect(paragraphs(null)).toEqual([]);
    expect(paragraphs(12)).toEqual(['12']);
  });
});
