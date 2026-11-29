import { loadSite } from './data/load';
import type { Site } from './data/types';
import { createRenderer, show } from './render';
import { startRouter } from './router';
import { loadErrorView } from './views/load-error';

async function main(): Promise<void> {
  const root = document.getElementById('app');
  if (!root) return;
  let site: Site;
  try {
    site = await loadSite();
  } catch {
    show(root, loadErrorView(), false);
    return;
  }
  startRouter(createRenderer(root, site));
}

main().catch(() => {});
