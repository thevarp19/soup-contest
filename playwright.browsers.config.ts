import base from './playwright.config';

/** The same suite in Firefox and WebKit (Safari's engine): the brief asks for current Chrome, Firefox and Safari. */
export default {
  ...base,
  projects: [
    { name: 'firefox', use: { browserName: 'firefox' as const } },
    { name: 'webkit', use: { browserName: 'webkit' as const } },
  ],
};
