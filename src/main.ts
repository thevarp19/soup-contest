import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/components/common.css';
import './styles/components/frame.css';
import './styles/components/controls.css';
import './styles/components/emblem.css';
import './styles/components/card.css';
import './styles/components/home.css';
import './styles/components/filters.css';
import './styles/components/project.css';
import './styles/components/data-text.css';
import { appShell, bareShell } from './components/shell';
import { initTheme } from './components/theme-switch';
import { loadSite } from './data/load';
import { clear } from './dom';
import { createRenderer, show } from './render';
import { startRouter } from './router';
import { loadErrorView } from './views/load-error';

/** Without site data there is no company to name, so the error stands alone in a bare frame. */
function showLoadError(app: HTMLElement): void {
  const frame = bareShell();
  clear(app);
  app.appendChild(frame.root);
  show(frame.main, loadErrorView(), false);
}

async function main(): Promise<void> {
  initTheme();
  const app = document.getElementById('app');
  if (!app) return;
  try {
    const site = await loadSite();
    const shell = appShell(site);
    app.appendChild(shell.root);
    startRouter(createRenderer(shell.main, site));
  } catch {
    showLoadError(app);
  }
}

// main() catches everything it awaits; what could still reject here is its own error view failing, and nothing is left to show then.
main().catch(() => {});
