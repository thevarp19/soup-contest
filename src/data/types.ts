export type StatusKind = 'released' | 'beta' | 'in_development' | 'archived' | 'other';
/** `raw` is the status value as given (trimmed), kept to be shown as it is; a project without a status has none. */
export interface Status { kind: StatusKind; key: string; label: string; raw?: string; note?: string }
export interface SafeLink { kind: string; kindLabel: string; label: string; href?: string; address?: string }
export interface Highlight { value?: string; label?: string }
export interface Feature { title?: string; text?: string }
/** `raw` is the value as given (trimmed); `src` / `href` is the address it resolves to. A `text` image is only its raw value. */
export type ProjectImage =
  | { kind: 'local'; src: string; raw: string } | { kind: 'external'; href: string; raw: string } | { kind: 'text'; text: string };
export interface Project {
  key: string;
  id: string; routable: boolean;
  name: string; status: Status; featured: boolean;
  tagline?: string; summary?: string; audience?: string; category?: string;
  license?: string; install?: string; updated?: string;
  description: string[]; tags: string[];
  links: SafeLink[]; highlights: Highlight[]; features: Feature[];
  image?: ProjectImage;
  parent?: { id: string; project?: Project };
  children: Project[];
}
export interface Company { name: string; tagline?: string; about: string[];
  email?: { text: string; href?: string }; links: SafeLink[] }
/** The projects of one status. `heading` stands over them on the home page; `counted` follows their number ("3 available now"). */
export interface StatusGroup { key: string; kind: StatusKind; label: string; heading: string; counted: string; projects: Project[] }
export interface Site { company: Company; projects: Project[]; groups: StatusGroup[];
  byId: Map<string, Project>; categories: string[] }
