import { features } from '../components/features';
import { highlights } from '../components/highlights';
import { icon } from '../components/icons';
import { installBlock } from '../components/install';
import { linkList } from '../components/link-list';
import { featuredMarker, statusBadge } from '../components/status-badge';
import type { Project, ProjectImage, Site } from '../data/types';
import { h, text, type Child } from '../dom';
import { projectHref } from '../router';
import type { View } from './types';

/**
 * The name is set as large as it can be without breaking a word on a phone:
 * a short name gets display type, a long name or a long single word steps down.
 */
function nameScale(name: string): 'l' | 'm' | 's' {
  const longestWord = Math.max(0, ...name.split(/\s+/).map((word) => word.length));
  if (name.length > 60 || longestWord > 18) return 's';
  return name.length > 24 || longestWord > 12 ? 'm' : 'l';
}

/** A titled row of the page. On wide screens the heading stands in a rail beside its content. */
function row(id: string, heading: string, body: HTMLElement, note?: string): HTMLElement {
  const titleId = `project-${id}-title`;
  return h('section', { class: 'detail section--split', aria: { labelledby: titleId } },
    h('div', { class: 'section__head' },
      h('h2', { id: titleId }, heading),
      note !== undefined && h('p', { class: 'section__note' }, note),
    ),
    body,
  );
}

/** The image value exactly as the data gives it, in words: `Image: <value>`. */
function imageValue(tag: 'p' | 'figcaption', cls: string, raw: string): HTMLElement {
  return h(tag, { class: cls }, h('span', { class: 'label' }, 'Image:'), ' ', h('span', { dir: 'auto' }, raw));
}

/**
 * The picture of a project that is a file of this site, captioned with its value as given.
 * The mat has a fixed shape, so the page does not move when the picture arrives. If it cannot
 * be loaded the figure goes away and the value stays, as text, at the end of the intro.
 */
function figure(image: Extract<ProjectImage, { kind: 'local' }>, name: string, intro: HTMLElement): HTMLElement {
  const box = h('figure', { class: 'project__figure' });
  const img = h('img', {
    attrs: { decoding: 'async', alt: `Project image: ${name}`, src: image.src },
    on: {
      error: () => {
        box.remove();
        intro.appendChild(imageValue('p', 'project__image-text', image.raw));
      },
    },
  });
  box.append(h('div', { class: 'project__mat' }, img), imageValue('figcaption', 'project__caption', image.raw));
  return box;
}

/** An image that is not a file of this site is never loaded: an address elsewhere is a link, anything else is text. */
function imageNote(image: Exclude<ProjectImage, { kind: 'local' }>): HTMLElement | undefined {
  if (image.kind === 'text') return imageValue('p', 'project__image-text', image.text);
  const { href, raw } = image;
  return linkList([{ kind: 'link', kindLabel: 'Image', label: 'Open image', href, address: raw }], { showAddress: true });
}

/** What it is, whether it can be used today, and what it does. */
function head(project: Project): HTMLElement {
  const { name, tagline, summary, image } = project;
  const intro = h('div', { class: 'project__intro' },
    h('h1', { class: 'project__name', tabIndex: -1, dir: 'auto', dataset: { scale: nameScale(name) } }, name),
    h('div', { class: 'project__status' }, statusBadge(project.status), project.featured && featuredMarker()),
    tagline !== undefined && h('p', {
      class: 'project__tagline', dir: 'auto', dataset: { scale: tagline.length > 80 ? 's' : 'l' },
    }, tagline),
    summary !== undefined && text('p', 'lead', summary),
    image !== undefined && image.kind !== 'local' && imageNote(image),
  );
  return h('header', { class: 'project__head' }, intro, image?.kind === 'local' && figure(image, name, intro));
}

const isDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
};

function fact(label: string, value: Child): HTMLElement {
  return h('div', { class: 'dl__row' }, h('dt', null, label), h('dd', null, value));
}

function facts(project: Project): HTMLElement | undefined {
  const { category, tags, license, updated, id } = project;
  const rows = [
    category !== undefined && fact('Category', h('span', { dir: 'auto' }, category)),
    tags.length > 0 && fact('Tags', h('ul', { class: 'chips' }, tags.map((tag) => text('li', 'chip', tag)))),
    license !== undefined && fact('License', h('span', { dir: 'auto' }, license)),
    updated !== undefined && fact('Last updated',
      h('time', { dir: 'auto', attrs: isDate(updated) ? { datetime: updated } : {} }, updated)),
    id !== '' && fact('Project ID', h('span', { dir: 'auto' }, id)),
  ].filter((r): r is HTMLElement => r !== false);
  return rows.length > 0 ? h('dl', { class: 'dl project__facts' }, rows) : undefined;
}

/** Another project, by name, with its status and its own one-line statement. A link when it has a page. */
function related(projects: Project[]): HTMLElement {
  return h('ul', { class: 'related' }, projects.map((p) => h('li', { class: 'related__item' },
    p.routable
      ? h('a', { class: 'related__name', href: projectHref(p.id), dir: 'auto' }, p.name)
      : text('span', 'related__name', p.name),
    ' ',
    statusBadge({ kind: p.status.kind, key: p.status.key, label: p.status.label }),
    p.tagline !== undefined && [' ', text('span', 'related__tagline', p.tagline)],
  )));
}

function relations(project: Project): HTMLElement | undefined {
  const { parent, children } = project;
  if (parent === undefined && children.length === 0) return undefined;
  return h('dl', { class: 'dl' },
    // A parent id that matches no project is still shown, as the plain text it is.
    parent !== undefined && fact('Part of', parent.project ? related([parent.project]) : h('span', { dir: 'auto' }, parent.id)),
    children.length > 0 && fact('Includes', related(children)),
  );
}

/**
 * The page of one project. It shows every field the data holds, in the order a reader asks:
 * what it is and whether it can be used today, proof, how to get it, then depth and reference.
 * A part without data is not created at all.
 */
export function projectView(site: Site, project: Project): View {
  const { install, description, audience } = project;
  const links = linkList(project.links, { showAddress: true });
  const featureList = features(project.features);
  const factList = facts(project);
  const relationList = relations(project);

  return {
    title: `${project.name} — ${site.company.name}`,
    node: h('article', { class: 'container project' },
      h('a', { class: 'back-link', href: '#/' }, icon('arrow-left'), 'All projects'),
      head(project),
      highlights(project.highlights),
      install !== undefined && row('install', 'Install', installBlock(install), 'Run this command in a terminal.'),
      links && row('links', 'Links', links),
      description.length > 0 && row('about', 'About this project',
        h('div', { class: 'prose' }, description.map((p) => h('p', { dir: 'auto' }, p)))),
      audience !== undefined && row('audience', 'Who it is for', h('div', { class: 'prose' }, h('p', { dir: 'auto' }, audience))),
      featureList && row('features', 'What it does', featureList),
      factList && row('details', 'Details', factList),
      relationList && row('related', 'Related projects', relationList),
    ),
  };
}
