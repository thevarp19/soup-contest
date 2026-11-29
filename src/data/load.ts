import { normalizeSite, SiteDataError } from './normalize';
import type { Site } from './types';

export async function loadSite(): Promise<Site> {
  const response = await fetch('./site.json');
  if (!response.ok) throw new SiteDataError(`site.json responded with ${response.status}`);
  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    throw new SiteDataError('site.json is not valid JSON');
  }
  return normalizeSite(raw, response.url || new URL('./site.json', location.href).href);
}
