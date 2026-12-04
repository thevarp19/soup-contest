import type { Project } from '../data/types';
import { h, text } from '../dom';
import { projectHref } from '../router';
import { cover } from './cover';
import { featuredMarker, statusBadge } from './status-badge';

/**
 * Opens the project when its card is pressed anywhere outside its own links,
 * unless the press ends a text selection or asks for a new tab or window.
 * Nothing is laid over the card for this, so every text on it stays a text to select and read.
 */
function openOnPress(href: string): (event: MouseEvent) => void {
  return (event) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const { target } = event;
    if (target instanceof Element && target.closest('a, button, input, select, label')) return;
    // A press that starts and ends on the cover cannot be the end of a selection drag, and some browsers
    // keep an old selection when a picture is pressed: there it opens the project whatever is selected.
    const onCover = target instanceof Element && target.closest('.cover') !== null;
    const selection = window.getSelection();
    if (!onCover && selection && !selection.isCollapsed) return;
    window.location.hash = href;
  };
}

/**
 * What is left of a card that could not be built: the name of the project and, if that can be built,
 * its status. The home page has to name every project whatever else goes wrong.
 */
function nameOnlyCard(project: Project): HTMLElement {
  let badge: HTMLElement | undefined;
  try {
    badge = statusBadge(project.status);
  } catch {
    /* the name alone */
  }
  return h('article', { class: 'card', dataset: { projectKey: project.key } },
    h('div', { class: 'card__head' }, text('h3', { class: 'card__title' }, project.name), badge));
}

/**
 * One project on the home page, in the order a reader asks about it:
 * what is it, can I use it, what does it do, who is it for.
 * Parts without data are not created; a project without a page of its own gets no link.
 * Keyboard and screen reader users open the project by its title or by "Details".
 * It never throws: one project that cannot be drawn must not cost the page its other cards.
 */
export function projectCard(project: Project): HTMLElement {
  try {
    return fullCard(project);
  } catch {
    return nameOnlyCard(project);
  }
}

function fullCard(project: Project): HTMLElement {
  const { name, featured, tagline, summary, audience, category } = project;
  const href = project.routable ? projectHref(project.id) : undefined;
  const parent = project.parent?.project;

  // The one data string not set by text(): the link is inside the heading, and the heading takes its direction
  // from the name. A link with a direction of its own would be left out when the browser works that out.
  const title = href !== undefined
    ? h('h3', { class: 'card__title', dir: 'auto', attrs: { translate: 'no' } }, h('a', { href }, name))
    : text('h3', { class: 'card__title', attrs: { translate: 'no' } }, name);
  const head = h('div', { class: 'card__head' },
    h('div', { class: 'card__name' },
      featured
        ? h('div', { class: 'card__top' }, title, featuredMarker())
        : title,
      statusBadge(project.status),
    ),
    tagline !== undefined && text('p', { class: 'card__tagline' }, tagline),
  );

  const hasBody = summary !== undefined || audience !== undefined;
  const body = hasBody && h('div', { class: 'card__body' },
    summary !== undefined && text('p', { class: 'card__summary' }, summary),
    audience !== undefined && h('p', { class: 'card__audience' },
      h('span', { class: 'label' }, 'For:'), ' ', text('span', null, audience)),
  );

  const hasFooter = category !== undefined || parent !== undefined || href !== undefined;
  const footer = hasFooter && h('div', { class: 'card__footer' },
    category !== undefined && text('span', { class: 'chip' }, category),
    parent !== undefined && h('span', null,
      'Part of ', text('a', { href: projectHref(parent.id) }, parent.name)),
    href !== undefined && h('a', { class: 'card__more', href, aria: { label: `Details: ${name}` } }, 'Details'),
  );

  return h('article', {
    class: ['card', featured && 'card--featured', href !== undefined && 'card--link'].filter(Boolean).join(' '),
    dataset: { projectKey: project.key, status: project.status.kind },
    on: href !== undefined ? { click: openOnPress(href) } : {},
  }, cover(project, 'banner'), head, body, footer);
}
