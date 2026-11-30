/* Scrolling and focus inside the page: jumps to a section, and the reader's place on the home page. */

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * Scrolls to a part of the current view and moves focus there.
 * The hash belongs to the router, so jumps inside a page are scripted, never "#id" links.
 */
export function reveal(target: HTMLElement, smooth = true): void {
  target.scrollIntoView({ behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'auto', block: 'start' });
  if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
  target.focus({ preventScroll: true });
}

/** Where the reader was on the home page when they left it: how far down, and the card of the project they opened. */
let place: { top: number; projectKey: string | undefined } | undefined;

/** Called while the home page is still on screen, just before another view replaces it. */
export function keepPlace(projectKey?: string): void {
  place = { top: window.scrollY, projectKey };
}

/** For a control that sends the reader to the top of the home page, not back to where they were. */
export function forgetPlace(): void {
  place = undefined;
}

/**
 * Puts the reader back where they left the home page, once it is on screen again: the same scroll
 * position, and focus on the title of the card they opened (or on the page heading if that card is gone).
 * With 40 projects, coming back to the top every time would cost them their place in the list.
 * Returns false when there is no place to go back to.
 */
export function returnToPlace(home: HTMLElement): boolean {
  if (!place) return false;
  const { top, projectKey } = place;
  place = undefined;
  window.scrollTo(0, top);
  const cards = [...home.querySelectorAll<HTMLElement>('[data-project-key]')];
  const opened = cards.find((card) => card.dataset.projectKey === projectKey)?.querySelector<HTMLElement>('.card__title a');
  (opened ?? home.querySelector('h1'))?.focus({ preventScroll: true });
  return true;
}
