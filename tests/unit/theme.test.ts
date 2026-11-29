import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initTheme, themeSwitch } from '../../src/components/theme-switch';

const root = document.documentElement;

beforeEach(() => {
  delete root.dataset.theme;
  localStorage.clear();
  document.body.replaceChildren();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('theme with storage that throws', () => {
  beforeEach(() => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied'); });
  });

  it('initTheme does not throw and leaves the theme to the system', () => {
    expect(() => initTheme()).not.toThrow();
    expect(root.dataset.theme).toBeUndefined();
  });

  it('clicking the switch does not throw and toggles the theme', () => {
    initTheme();
    const button = themeSwitch();
    document.body.appendChild(button);
    expect(button.getAttribute('aria-pressed')).toBe('false');

    expect(() => button.click()).not.toThrow();
    expect(root.dataset.theme).toBe('dark');
    expect(button.getAttribute('aria-pressed')).toBe('true');

    expect(() => button.click()).not.toThrow();
    expect(root.dataset.theme).toBe('light');
    expect(button.getAttribute('aria-pressed')).toBe('false');
  });
});

describe('theme with working storage', () => {
  it('initTheme applies a stored choice and ignores anything else', () => {
    localStorage.setItem('theme', 'dark');
    initTheme();
    expect(root.dataset.theme).toBe('dark');

    delete root.dataset.theme;
    localStorage.setItem('theme', '<img src=x>');
    initTheme();
    expect(root.dataset.theme).toBeUndefined();
  });

  it('the switch is a labelled toggle button that stores the choice', () => {
    const button = themeSwitch();
    expect(button.tagName).toBe('BUTTON');
    expect(button.getAttribute('type')).toBe('button');
    expect(button.getAttribute('aria-label')).toBe('Dark theme');

    button.click();
    expect(localStorage.getItem('theme')).toBe('dark');
    button.click();
    expect(localStorage.getItem('theme')).toBe('light');
  });

  it('the switch starts pressed when the dark theme is already applied', () => {
    root.dataset.theme = 'dark';
    expect(themeSwitch().getAttribute('aria-pressed')).toBe('true');
  });
});
