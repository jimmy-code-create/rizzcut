/**
 * Application chrome: menu bar popovers, the tool rail, the narrow-screen
 * drawers and the status bar. It holds no project state; menus ask `getState`
 * what to enable and every command goes through the `actions` map.
 */

import { icon } from './icons.js';

export const MENUS = [
  {
    id: 'file',
    label: 'File',
    items: [
      { label: 'New project…', shortcut: 'Ctrl N', action: 'new-project' },
      { label: 'Open project JSON…', shortcut: 'Ctrl O', action: 'open-project' },
      { label: 'Save project JSON', shortcut: 'Ctrl S', action: 'save-project' },
      { sep: true },
      { label: 'Import media…', shortcut: 'Drop files', action: 'import-media' },
      { label: 'Import audio…', action: 'import-audio' },
      { label: 'Import captions (SRT/VTT)…', action: 'import-captions' },
      { sep: true },
      { label: 'Export video…', action: 'export' },
      { sep: true },
      { label: 'Load example — Aurora promo', action: 'example-promo' },
      { label: 'Load example — Glitch reel', action: 'example-reel' },
      { label: 'Load example — Effect pack (new assets)', action: 'example-pack' },
      { label: 'Load example — Effects lab', action: 'example-lab' },
      { label: 'Load example — AI showcase', action: 'example-ai' },
      { label: 'Load example — Colour suite', action: 'example-suite' },
    ],
  },
  {
    id: 'edit',
    label: 'Edit',
    items: [
      { label: 'Undo', shortcut: 'Ctrl Z', action: 'undo', needs: 'undo' },
      { label: 'Redo', shortcut: 'Ctrl ⇧ Z', action: 'redo', needs: 'redo' },
      { sep: true },
      { label: 'Duplicate clip', shortcut: 'Ctrl D', action: 'duplicate', needs: 'selection' },
      { label: 'Delete clip', shortcut: 'Del', action: 'delete', needs: 'selection' },
    ],
  },
  {
    id: 'clip',
    label: 'Clip',
    items: [
      { label: 'Add text at playhead', shortcut: 'T', action: 'add-text' },
      { label: 'Add sound at playhead', shortcut: 'S', action: 'add-sound' },
      { sep: true },
      { label: 'Split at playhead', shortcut: 'C', action: 'split', needs: 'selection' },
      { label: 'Freeze frame at playhead', action: 'freeze', needs: 'selection' },
      { label: 'Reverse clip', action: 'reverse', needs: 'selection' },
      { label: 'Detach audio', action: 'detach-audio', needs: 'selection' },
    ],
  },
  {
    id: 'view',
    label: 'View',
    items: [
      { label: 'Media panel', shortcut: 'M', action: 'toggle-media' },
      { label: 'Inspector', shortcut: 'I', action: 'toggle-inspector' },
      { label: 'Safe guides', shortcut: 'G', action: 'toggle-guides' },
      { sep: true },
      { label: 'Zoom timeline in', action: 'zoom-in' },
      { label: 'Zoom timeline out', action: 'zoom-out' },
    ],
  },
  {
    id: 'help',
    label: 'Help',
    items: [
      { label: 'Tutorials', action: 'tutorials' },
      { label: 'Guided tour', action: 'tour' },
      { label: 'Keyboard shortcuts', action: 'shortcuts' },
      { label: 'Open test harness', action: 'test-page' },
      { label: 'Timeline format reference', action: 'format-docs' },
      { label: 'Phase 2 roadmap', action: 'roadmap' },
    ],
  },
];

const TOOLS = {
  select: {
    label: 'Selection tool',
    hint: 'Click a clip to inspect · drag to move · drag an edge to trim',
  },
  text: {
    label: 'Text tool',
    hint: 'Press T or click to drop a title at the playhead',
  },
  razor: {
    label: 'Razor tool',
    hint: 'Select a clip and press C to split it at the playhead',
  },
};

export function createShell({ actions, getState, onTool }) {
  const app = document.getElementById('app');
  const menuBar = document.getElementById('app-menus');
  const popover = document.getElementById('app-menu');
  const backdrop = document.getElementById('drawer-backdrop');
  const statusDot = document.getElementById('status-dot');
  const statusMessage = document.getElementById('status-message');
  const statusTool = document.getElementById('status-tool');
  const statusHint = document.getElementById('status-hint');
  const docName = document.getElementById('mb-doc-name');
  const formatBadge = document.getElementById('mb-format');
  const fpsBadge = document.getElementById('mb-fps');
  const dirtyBadge = document.getElementById('mb-dirty');

  const menuButtons = new Map();
  let openMenu = null;
  let openAnchor = null;
  let tool = 'select';

  function closeMenu() {
    popover.hidden = true;
    popover.replaceChildren();
    if (openAnchor) openAnchor.setAttribute('aria-expanded', 'false');
    openMenu = null;
    openAnchor = null;
  }

  function showMenu(menu, anchor) {
    if (openMenu === menu.id) {
      closeMenu();
      return;
    }
    closeMenu();
    const state = getState?.() ?? {};
    for (const item of menu.items) {
      if (item.sep) {
        popover.append(Object.assign(document.createElement('div'), { className: 'app-menu__sep' }));
        continue;
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'app-menu__item';
      const label = document.createElement('span');
      label.className = 'app-menu__label';
      label.textContent = item.label;
      button.append(label);
      if (item.shortcut) {
        const key = document.createElement('kbd');
        key.className = 'app-menu__key';
        key.textContent = item.shortcut;
        button.append(key);
      }
      button.disabled =
        (item.needs === 'undo' && !state.canUndo)
        || (item.needs === 'redo' && !state.canRedo)
        || (item.needs === 'selection' && !state.hasSelection);
      button.addEventListener('click', () => {
        closeMenu();
        actions[item.action]?.();
      });
      popover.append(button);
    }

    popover.hidden = false;
    openMenu = menu.id;
    openAnchor = anchor;
    anchor.setAttribute('aria-expanded', 'true');

    const rect = anchor.getBoundingClientRect();
    const width = popover.offsetWidth;
    popover.style.left = `${Math.max(6, Math.min(rect.left, window.innerWidth - width - 8))}px`;
    popover.style.top = `${rect.bottom + 2}px`;
  }

  for (const menu of MENUS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'menu';
    button.dataset.menu = menu.id;
    button.textContent = menu.label;
    button.setAttribute('aria-haspopup', 'true');
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      showMenu(menu, button);
    });
    button.addEventListener('pointerenter', () => {
      if (openMenu && openMenu !== menu.id) showMenu(menu, button);
    });
    menuButtons.set(menu.id, button);
    menuBar.append(button);
  }

  document.addEventListener('pointerdown', (event) => {
    if (popover.hidden) return;
    if (popover.contains(event.target) || event.target.closest('.menu')) return;
    closeMenu();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !popover.hidden) closeMenu();
  });
  window.addEventListener('resize', closeMenu);

  /* ------------------------------------------------------------------ drawers */

  function syncDrawers() {
    const open = app.classList.contains('show-media') || app.classList.contains('show-inspector');
    backdrop.hidden = !open;
  }

  function setDrawer(which, open) {
    const other = which === 'media' ? 'show-inspector' : 'show-media';
    app.classList.toggle(which === 'media' ? 'show-media' : 'show-inspector', Boolean(open));
    if (open) app.classList.remove(other);
    syncDrawers();
  }

  function toggleDrawer(which) {
    // Above the drawer breakpoint the panels share the workspace instead of
    // overlaying it, so M/I collapse them rather than opening a drawer.
    if (!window.matchMedia('(max-width: 980px)').matches) {
      const hidden = which === 'media' ? 'hide-media' : 'hide-inspector';
      const next = !app.classList.contains(hidden);
      app.classList.toggle(hidden, next);
      setStatus(`${which === 'media' ? 'Project bin' : 'Inspector'} ${next ? 'hidden' : 'shown'}`, 'idle');
      return;
    }
    const className = which === 'media' ? 'show-media' : 'show-inspector';
    const next = !app.classList.contains(className);
    app.classList.remove('show-media', 'show-inspector');
    if (next) app.classList.add(className);
    syncDrawers();
  }

  function closeDrawers() {
    app.classList.remove('show-media', 'show-inspector');
    syncDrawers();
  }

  backdrop.addEventListener('click', () => {
    app.classList.remove('show-media', 'show-inspector');
    syncDrawers();
  });

  for (const button of document.querySelectorAll('#toggle-media, #media-close')) {
    button.addEventListener('click', () => toggleDrawer('media'));
  }
  for (const button of document.querySelectorAll('#toggle-inspector, #inspector-close')) {
    button.addEventListener('click', () => toggleDrawer('inspector'));
  }

  /* --------------------------------------------------------------- static bind */

  for (const node of document.querySelectorAll('[data-action]')) {
    node.addEventListener('click', () => actions[node.dataset.action]?.());
  }

  for (const button of document.querySelectorAll('[data-tool]')) {
    button.addEventListener('click', () => {
      const next = button.dataset.tool;
      setTool(next);
      onTool?.(next);
    });
  }

  const shortcutsDialog = document.getElementById('shortcuts-dialog');
  let shortcutsReturnFocus = null;

  function closeShortcuts() {
    if (!shortcutsDialog || shortcutsDialog.hidden) return;
    shortcutsDialog.hidden = true;
    shortcutsReturnFocus?.focus?.();
    shortcutsReturnFocus = null;
  }

  function openShortcuts() {
    if (!shortcutsDialog) return;
    shortcutsReturnFocus = document.activeElement;
    shortcutsDialog.hidden = false;
    shortcutsDialog.querySelector('button')?.focus();
  }

  for (const node of shortcutsDialog?.querySelectorAll('[data-close]') ?? []) {
    node.addEventListener('click', closeShortcuts);
  }
  shortcutsDialog?.addEventListener('click', (event) => {
    if (event.target === shortcutsDialog) closeShortcuts();
  });
  document.addEventListener('keydown', (event) => {
    if (!shortcutsDialog || shortcutsDialog.hidden) return;
    if (event.key === 'Escape') {
      closeShortcuts();
      return;
    }
    if (event.key === 'Tab') {
      const list = [...shortcutsDialog.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
        .filter((node) => node.offsetParent !== null);
      if (!list.length) return;
      event.preventDefault();
      const index = list.indexOf(document.activeElement);
      const next = (index + (event.shiftKey ? -1 : 1) + list.length) % list.length;
      list[next].focus();
    }
  });

  function setTool(next) {
    if (!TOOLS[next]) return;
    tool = next;
    for (const button of document.querySelectorAll('[data-tool]')) {
      button.classList.toggle('is-active', button.dataset.tool === next);
    }
    statusTool.textContent = TOOLS[next].label;
    statusHint.textContent = TOOLS[next].hint;
  }

  function setStatus(message, tone = 'idle') {
    statusMessage.textContent = message;
    statusDot.dataset.tone = tone;
  }

  function setDocument({ name, aspect, fps, dirty }) {
    docName.textContent = name || 'Untitled project';
    formatBadge.textContent = aspect || '—';
    fpsBadge.textContent = fps ? `${fps} fps` : '—';
    dirtyBadge.textContent = dirty ? 'Edited' : 'Saved';
    dirtyBadge.classList.toggle('is-dirty', Boolean(dirty));
    document.title = `${name || 'Untitled project'} — RizzCut`;
  }

  setTool(tool);

  return {
    setTool,
    setStatus,
    setDocument,
    toggleMedia() {
      toggleDrawer('media');
    },
    toggleInspector() {
      toggleDrawer('inspector');
    },
    closeDrawers,
    closeMenu,
    openShortcuts,
    get tool() {
      return tool;
    },
  };
}
