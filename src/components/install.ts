import { h } from '../dom';
import { icon } from './icons';

const COPIED = 'Copied';
const COPY_BY_HAND = 'Press Ctrl+C or ⌘C to copy';
const COPIED_SHOWN_MS = 4000;

function select(node: Node): void {
  try {
    const selection = window.getSelection();
    if (!selection) return;
    const range = document.createRange();
    range.selectNodeContents(node);
    selection.removeAllRanges();
    selection.addRange(range);
  } catch {
    /* nothing to select with: the command is still on screen to copy by hand */
  }
}

/**
 * An install command, wrapped to the width of its block however long it is, with a Copy button
 * that copies it exactly as the data gives it.
 * The clipboard may be missing (insecure origin) or refuse; then the command is selected
 * and the status says how to copy it. The status is a live region, so it is also announced.
 */
export function installBlock(command: string): HTMLElement {
  const code = h('code', null, command);
  const status = h('span', { class: 'install__status', role: 'status', aria: { live: 'polite' } });

  // One timer at most: every new status cancels the clearing of the one before it.
  let clearing: ReturnType<typeof setTimeout> | undefined;
  const say = (message: string, shownMs?: number): void => {
    clearTimeout(clearing);
    status.textContent = message;
    clearing = shownMs === undefined ? undefined : setTimeout(() => { status.textContent = ''; }, shownMs);
  };
  const copied = (): void => say(COPIED, COPIED_SHOWN_MS);
  const copyByHand = (): void => {
    select(code);
    say(COPY_BY_HAND);
  };
  const copy = (): void => {
    try {
      const { clipboard } = navigator;
      if (clipboard) clipboard.writeText(command).then(copied, copyByHand);
      else copyByHand();
    } catch {
      copyByHand();
    }
  };

  return h('div', { class: 'code-block install' },
    h('pre', { dir: 'ltr' }, code),
    h('div', { class: 'install__action' },
      status,
      h('button', { type: 'button', class: 'btn', on: { click: copy } }, icon('copy'), 'Copy'),
    ),
  );
}
