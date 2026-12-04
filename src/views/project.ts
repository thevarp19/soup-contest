import { emblem } from '../components/emblem';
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

/**
 * The picture of a project that is a file of this site. Its box has a fixed shape, so the page
 * does not move when the picture arrives. If it cannot be loaded the whole figure goes away;
 * the image value itself is always in the details list, so nothing is lost with it.
 */
function figure(src: string, name: string): HTMLElement {
  const box = h('figure', { class: 'project__figure' });
  box.appendChild(h('img', {
    attrs: { decoding: 'async', alt: `Project image: ${name}`, src },
    on: { error: () => box.remove() },
  }));
  return box;
}

/** What it is, whether it can be used today, and what it does. */
function head(project: Project): HTMLElement {
  const { name, tagline, summary, image } = project;
  return h('header', { class: 'project__head' },
    h('div', { class: 'project__intro' },
      h('div', { class: 'project__title' },
        emblem(project, 'l'),
        text('h1', { class: 'project__name', tabIndex: -1, dataset: { scale: nameScale(name) }, attrs: { translate: 'no' } }, name),
      ),
      h('div', { class: 'project__status' }, statusBadge(project.status), project.featured && featuredMarker()),
      tagline !== undefined && text('p', { class: 'project__tagline', dataset: { scale: tagline.length > 80 ? 's' : 'l' } }, tagline),
      summary !== undefined && text('p', { class: 'lead' }, summary),
    ),
    image?.kind === 'local' && figure(image.src, name),
  );
}

const isDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
};

function fact(label: string, value: Child): HTMLElement {
  return h('div', { class: 'dl__row' }, h('dt', null, label), h('dd', null, value));
}

/**
 * The image value exactly as the data gives it. An address on another site is never loaded here,
 * so it also gets a link to open it.
 */
function imageFact(image: ProjectImage): HTMLElement {
  const raw = text('span', null, image.kind === 'text' ? image.text : image.raw);
  if (image.kind !== 'external') return raw;
  return h('div', { class: 'project__image-fact' },
    raw, ' ',
    h('a', { class: 'link-icon', href: image.href, attrs: { rel: 'noopener noreferrer' } },
      icon('external'), h('span', { class: 'link-icon__label' }, 'Open image')),
  );
}

function facts(project: Project): HTMLElement | undefined {
  const { category, tags, license, updated, status, image, parent, id } = project;
  const rows = [
    category !== undefined && fact('Category', text('span', null, category)),
    tags.length > 0 && fact('Tags', h('ul', { class: 'chips' }, tags.map((tag) => text('li', { class: 'chip' }, tag)))),
    license !== undefined && fact('License', text('span', null, license)),
    updated !== undefined && fact('Last updated',
      text('time', { attrs: isDate(updated) ? { datetime: updated } : {} }, updated)),
    // The status value itself, beside the plain words for it at the top of the page.
    status.raw !== undefined && fact('Status', text('span', null, status.raw)),
    image !== undefined && fact('Image', imageFact(image)),
    // The parent exactly as the data names it, whether or not a project has that id.
    parent !== undefined && fact('Parent project', text('span', null, parent.id)),
    id !== '' && fact('Project ID', text('span', null, id)),
  ].filter((r): r is HTMLElement => r !== false);
  return rows.length > 0 ? h('dl', { class: 'dl' }, rows) : undefined;
}

/** Another project, by name, with its status and its own one-line statement. A link when it has a page. */
function related(projects: Project[]): HTMLElement {
  return h('ul', { class: 'related' }, projects.map((p) => h('li', { class: 'related__item' },
    p.routable
      ? text('a', { class: 'related__name', href: projectHref(p.id) }, p.name)
      : text('span', { class: 'related__name' }, p.name),
    ' ',
    statusBadge({ kind: p.status.kind, key: p.status.key, label: p.status.label }),
    p.tagline !== undefined && [' ', text('span', { class: 'related__tagline' }, p.tagline)],
  )));
}

/** The projects this one is tied to: the one it is part of, when the data set has it, and the ones it includes. */
function relations(project: Project): HTMLElement | undefined {
  const parent = project.parent?.project;
  const { children } = project;
  if (parent === undefined && children.length === 0) return undefined;
  return h('dl', { class: 'dl' },
    parent !== undefined && fact('Part of', related([parent])),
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
    node: h('article', { class: 'project' },
      h('div', { class: 'project__band band' },
        h('div', { class: 'container' },
          h('a', { class: 'back-link', href: '#/' }, icon('arrow-left'), 'All projects'),
          head(project),
        ),
      ),
      h('div', { class: 'container project__body' },
        highlights(project.highlights),
        install !== undefined && row('install', 'Install', installBlock(install), 'Run this command in a terminal.'),
        links && row('links', 'Links', links),
        description.length > 0 && row('about', 'About this project',
        h('div', { class: 'prose' }, description.map((p) => text('p', null, p)))),
        audience !== undefined && row('audience', 'Who it is for', h('div', { class: 'prose' }, text('p', null, audience))),
        featureList && row('features', 'What it does', featureList),
        factList && row('details', 'Details', factList),
        relationList && row('related', 'Related projects', relationList),
      ),
    ),
  };
}
