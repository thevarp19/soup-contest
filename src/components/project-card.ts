import type { Project } from '../data/types';
import { h, text } from '../dom';
import { projectHref } from '../router';
import { icon } from './icons';
import { statusBadge } from './status-badge';

/**
 * One project on the home page, in the order a reader asks about it:
 * what is it, can I use it, what does it do, who is it for.
 * Parts without data are not created; a project without a page of its own gets no link.
 */
export function projectCard(project: Project): HTMLElement {
  const { name, featured, tagline, summary, audience, category } = project;
  const href = project.routable ? projectHref(project.id) : undefined;
  const parent = project.parent?.project;

  const title = h('h3', { class: 'card__title', dir: 'auto' }, href !== undefined ? h('a', { href }, name) : name);
  const head = h('div', { class: 'card__head' },
    featured
      ? h('div', { class: 'card__top' }, title, h('span', { class: 'badge badge--accent' }, icon('star'), 'Featured'))
      : title,
    statusBadge(project.status),
    tagline !== undefined && text('p', 'card__tagline', tagline),
  );

  const hasBody = summary !== undefined || audience !== undefined;
  const body = hasBody && h('div', { class: 'card__body' },
    summary !== undefined && text('p', 'card__summary', summary),
    audience !== undefined && h('p', { class: 'card__audience' },
      h('span', { class: 'label' }, 'For:'), ' ', h('span', { dir: 'auto' }, audience)),
  );

  const hasFooter = category !== undefined || parent !== undefined || href !== undefined;
  const footer = hasFooter && h('div', { class: 'card__footer' },
    category !== undefined && text('span', 'chip', category),
    parent !== undefined && h('span', { class: 'card__parent' },
      'Part of ', h('a', { href: projectHref(parent.id), dir: 'auto' }, parent.name)),
    href !== undefined && h('a', { class: 'card__more', href, aria: { label: `Details: ${name}` } }, 'Details'),
  );

  return h('article', {
    class: featured ? 'card card--featured' : 'card',
    dataset: { projectKey: project.key, status: project.status.key, category: category ?? '' },
  }, head, body, footer);
}
