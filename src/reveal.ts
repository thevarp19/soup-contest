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
