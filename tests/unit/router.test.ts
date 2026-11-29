import { describe, expect, it } from 'vitest';
import { parseHash, projectHref } from '../../src/router';

describe('parseHash', () => {
  it('maps home forms', () => {
    expect(parseHash('')).toEqual({ name: 'home' });
    expect(parseHash('#')).toEqual({ name: 'home' });
    expect(parseHash('#/')).toEqual({ name: 'home' });
  });
  it('maps project routes', () => {
    expect(parseHash('#/projects/soup-cli')).toEqual({ name: 'project', id: 'soup-cli' });
    expect(parseHash('#/projects/soup-cli/')).toEqual({ name: 'project', id: 'soup-cli' });
    expect(parseHash('#/projects/a%20b')).toEqual({ name: 'project', id: 'a b' });
  });
  it('maps everything else to not-found', () => {
    expect(parseHash('#/projects/%E0%A4%A')).toEqual({ name: 'not-found' });
    expect(parseHash('#/projects/')).toEqual({ name: 'not-found' });
    expect(parseHash('#/garbage')).toEqual({ name: 'not-found' });
  });
  it('builds project hrefs', () => {
    expect(projectHref('a b')).toBe('#/projects/a%20b');
  });
});
