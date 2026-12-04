/* Scrolling and focus inside the page: jumps to a section, and the reader's place on the home page. */

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

const LANDED = 'data-landed';
/** How long a heading stays marked: a little longer than the fade it gets in components/home.css ("Landing"). */
const LANDED_MS = 2000;

/**
 * Marks the first heading of the place a jump has landed on, so the eye finds it: the style sheet
 * answers the mark with a tint that fades. Nothing is added to the page and nothing in it moves.
 * The mark comes off by the clock, not when the fade ends: a fade that is cut short (a filter hides
 * the section) reports no end, and a mark left behind would play again when the section comes back.
 */
function markLanding(target: HTMLElement): void {
  const heading = [...target.querySelectorAll('h2')].find((h2) => h2.closest('[hidden]') === null);
  if (!heading || heading.hasAttribute(LANDED)) return;
  heading.setAttribute(LANDED, '');
  setTimeout(() => heading.removeAttribute(LANDED), LANDED_MS);
}

/**
 * Scrolls to a part of the current view and moves focus there.
 * The hash belongs to the router, so jumps inside a page are scripted, never "#id" links.
 * Under prefers-reduced-motion the page is there at once and nothing is marked.
 */
export function reveal(target: HTMLElement, smooth = true): void {
  const still = prefersReducedMotion();
  target.scrollIntoView({ behavior: smooth && !still ? 'smooth' : 'auto', block: 'start' });
  if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
  target.focus({ preventScroll: true });
  if (!still) markLanding(target);
}

/** Where the reader was on the home page when they left it: how far down, and the card of the project they opened. */
let place: { top: number; projectKey: string | undefined } | undefined;

/**
 * How far down the page was when the last Back, Forward or hash change began. WebKit, on Forward, moves
 * the page to the top of the entry it goes to before the route change is reported, even with
 * history.scrollRestoration set to manual; "popstate" comes first, while the page is still where it was.
 */
let traversal: { top: number; hash: string } | undefined;

/** Started once with the router: notes the position at every "popstate". */
export function watchTraversals(): void {
  window.addEventListener('popstate', () => {
    traversal = { top: window.scrollY, hash: window.location.hash };
  });
}

/**
 * Called while the home page is still on screen, just before another view replaces it. The position
 * noted at "popstate" counts only if it belongs to this change of address.
 */
export function keepPlace(projectKey?: string): void {
  const top = traversal?.hash === window.location.hash ? traversal.top : window.scrollY;
  traversal = undefined;
  place = { top, projectKey };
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
