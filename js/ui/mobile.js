/**
 * The phone shell. Above 880 px the editor is the dense desktop layout it has
 * always been; at or below it (or on a coarse pointer) this module turns the
 * same DOM into a thumb-first app: compact top bar, full-bleed monitor, docked
 * timeline, a bottom tool rail and bottom sheets for the bin and inspector.
 *
 * Nothing is duplicated — the existing panels are moved into the sheets and
 * moved back when the viewport grows again, so there is one source of truth.
 */

import { icon } from './icons.js';
import { MENUS } from './shell.js';

const MOBILE_QUERY = '(max-width: 880px)';

const SHEETS = [
  { id: 'media', title: 'Media', selector: '.panel--media' },
  { id: 'inspector', title: 'Inspector', selector: '.panel--inspector' },
  { id: 'menu', title: 'Menu', selector: null },
];

const TOOLS = [
  { id: 'split', label: 'Split', icon: 'split' },
  { id: 'text', label: 'Text', icon: 'text' },
  { id: 'audio', label: 'Audio', icon: 'music' },
  { id: 'captions', label: 'Captions', icon: 'captions' },
  { id: 'effects', label: 'Effects', icon: 'sparkle' },
  { id: 'adjust', label: 'Adjust', icon: 'adjust' },
  { id: 'learn', label: 'Learn', icon: 'tutorial' },
];

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export function initMobile({ actions, onTool, getState }) {
  const app = document.getElementById('app');
  const mediaQuery = window.matchMedia(MOBILE_QUERY);
  const home = new Map();

  for (const spec of SHEETS) {
    if (!spec.selector) continue;
    const node = document.querySelector(spec.selector);
    if (node) home.set(spec.id, { node, parent: node.parentNode, next: node.nextSibling });
  }

  /* ------------------------------------------------------------------ sheets */

  const hosts = new Map();

  function buildSheet(spec) {
    const host = el('div', 'rc-sheet-host');
    host.hidden = true;
    host.dataset.sheet = spec.id;
    host.innerHTML = `
      <div class="rc-sheet__backdrop" data-close></div>
      <section class="rc-sheet" role="dialog" aria-modal="true" aria-label="${spec.title}">
        <div class="rc-sheet__grab" data-grab aria-hidden="true"></div>
        <header class="rc-sheet__head">
          <h2 class="rc-sheet__title">${spec.title}</h2>
          <button class="rc-sheet__close" type="button" data-close aria-label="Close ${spec.title}">
            ${icon('close', 18)}
          </button>
        </header>
        <div class="rc-sheet__body" data-body></div>
      </section>
    `;
    document.body.append(host);
    hosts.set(spec.id, host);

    host.addEventListener('click', (event) => {
      if (event.target.closest('[data-close]')) closeSheet();
    });

    // Drag the grabber or the header down to dismiss, like a native sheet:
    // the sheet follows the finger 1:1, rubber-bands upward, the backdrop fades,
    // and a fast flick closes it even before it travels the full distance.
    const grab = host.querySelector('[data-grab]');
    const head = host.querySelector('.rc-sheet__head');
    const sheet = host.querySelector('.rc-sheet');
    const backdrop = host.querySelector('.rc-sheet__backdrop');
    let drag = null;
    let raf = 0;

    const startDrag = (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (event.target.closest('button')) return;
      drag = {
        startY: event.clientY,
        lastY: event.clientY,
        lastTime: performance.now(),
        dy: 0,
        velocity: 0,
      };
      sheet.style.transition = 'none';
      event.currentTarget.setPointerCapture?.(event.pointerId);
    };

    const moveDrag = (event) => {
      if (!drag) return;
      const raw = event.clientY - drag.startY;
      drag.dy = raw > 0 ? raw : raw * 0.22;
      const now = performance.now();
      drag.velocity = (event.clientY - drag.lastY) / Math.max(1, now - drag.lastTime);
      drag.lastY = event.clientY;
      drag.lastTime = now;
      if (event.cancelable) event.preventDefault();
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (!drag) return;
        sheet.style.transform = `translateY(${drag.dy}px)`;
        if (backdrop) backdrop.style.opacity = String(Math.max(0.2, 1 - Math.max(0, drag.dy) / 260));
      });
    };

    const endDrag = () => {
      if (!drag) return;
      const { dy, velocity } = drag;
      drag = null;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      sheet.style.transition = '';
      sheet.style.transform = '';
      if (backdrop) backdrop.style.opacity = '';
      if (dy > 96 || velocity > 0.65) closeSheet();
    };

    for (const handle of [grab, head]) {
      handle.addEventListener('pointerdown', startDrag);
      handle.addEventListener('pointermove', moveDrag);
      handle.addEventListener('pointerup', endDrag);
      handle.addEventListener('pointercancel', endDrag);
    }

    return host;
  }

  let openSheetId = null;
  let returnFocus = null;

  function openSheet(id) {
    const spec = SHEETS.find((entry) => entry.id === id);
    if (!spec) return;
    if (openSheetId === id) return;
    closeSheet();

    const host = hosts.get(id) ?? buildSheet(spec);

    if (spec.id === 'menu') {
      const body = host.querySelector('[data-body]');
      body.replaceChildren(buildMenuList());
    } else {
      const entry = home.get(id);
      if (!entry) return;
      host.querySelector('[data-body]').append(entry.node);
    }

    returnFocus = document.activeElement;
    host.hidden = false;
    // next frame so the transform transition runs from the closed position
    requestAnimationFrame(() => host.classList.add('is-open'));
    openSheetId = id;
    const sheetEl = host.querySelector('.rc-sheet');
    if (sheetEl && !sheetEl.hasAttribute('tabindex')) sheetEl.setAttribute('tabindex', '-1');
    sheetEl?.focus?.({ preventScroll: true });
  }

  function closeSheet() {
    if (!openSheetId) return;
    const host = hosts.get(openSheetId);
    host?.classList.remove('is-open');
    const id = openSheetId;
    openSheetId = null;
    window.setTimeout(() => {
      if (openSheetId) return;
      if (host) host.hidden = true;
      const entry = home.get(id);
      if (entry && entry.node.parentNode !== entry.parent) {
        entry.parent.insertBefore(entry.node, entry.next);
      }
    }, 240);
    returnFocus?.focus?.({ preventScroll: true });
    returnFocus = null;
  }

  function menuItem(label, run, { hint } = {}) {
    const button = el('button', 'rc-guide');
    button.type = 'button';
    const text = el('span', 'rc-guide__text');
    text.append(el('span', 'rc-guide__title', label));
    if (hint) text.append(el('span', 'rc-guide__sub', hint));
    button.append(text, el('span', 'rc-guide__go', '›'));
    button.addEventListener('click', () => {
      closeSheet();
      window.setTimeout(() => run?.(), 180);
    });
    return button;
  }

  function buildMenuList() {
    const wrap = el('div', 'rc-guides');
    for (const menu of MENUS) {
      wrap.append(el('h3', 'rc-menu-group', menu.label));
      for (const item of menu.items) {
        if (item.sep) continue;
        wrap.append(menuItem(item.label.replace(/…$/, ''), () => actions[item.action]?.(), {
          hint: item.shortcut,
        }));
      }
    }
    return wrap;
  }

  /* -------------------------------------------------------------------- rail */

  const rail = el('nav', 'rc-rail');
  rail.setAttribute('aria-label', 'Editing tools');
  for (const tool of TOOLS) {
    const button = el('button', 'rc-rail__btn');
    button.type = 'button';
    button.dataset.rail = tool.id;
    button.innerHTML = `<span class="ic">${icon(tool.icon, 21)}</span><span>${tool.label}</span>`;
    button.addEventListener('click', () => {
      if (tool.id === 'split') actions.split?.();
      else if (tool.id === 'text') actions['add-text']?.();
      else if (tool.id === 'captions') actions['import-captions']?.();
      else onTool?.(tool.id);
    });
    rail.append(button);
  }

  /* ------------------------------------------------------------------- toast */

  const toast = el('div', 'rc-toast');
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  document.body.append(toast);
  let toastTimer = 0;

  function showToast(message, tone = 'idle') {
    if (!message) return;
    toast.textContent = message;
    toast.dataset.tone = tone;
    toast.classList.add('is-on');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('is-on'), 2600);
  }

  const statusNode = document.getElementById('status-message');
  const dot = document.getElementById('status-dot');
  if (statusNode) {
    new MutationObserver(() => {
      if (!document.body.classList.contains('rc-mobile')) return;
      showToast(statusNode.textContent, dot?.dataset.tone ?? 'idle');
    }).observe(statusNode, { childList: true, characterData: true, subtree: true });
  }

  /* -------------------------------------------------------------- breakpoint */

  function apply(mobile) {
    document.body.classList.toggle('rc-mobile', mobile);
    if (mobile) {
      app.append(rail);
      app.append(toast);
    } else {
      closeSheet();
      document.body.append(rail);
      document.body.append(toast);
      rail.remove();
      // Panels go home; the sheet host stays parked but empty and hidden.
      for (const [, entry] of home) {
        if (entry.node.parentNode !== entry.parent) {
          entry.parent.insertBefore(entry.node, entry.next);
        }
      }
      for (const host of hosts.values()) {
        host.hidden = true;
        host.classList.remove('is-open');
      }
    }
    window.dispatchEvent(new Event('resize'));
  }

  apply(mediaQuery.matches);
  mediaQuery.addEventListener('change', (event) => apply(event.matches));

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && openSheetId) closeSheet();
  });

  // Opening the sheet navigates nowhere: keep focus inside it while it is open.
  document.addEventListener('focusin', (event) => {
    if (!openSheetId) return;
    const host = hosts.get(openSheetId);
    if (host && !host.contains(event.target)) host.querySelector('.rc-sheet__close')?.focus?.();
  });

  const menuButton = document.getElementById('rc-menu');
  menuButton?.addEventListener('click', () => openSheet('menu'));

  return {
    openSheet,
    closeSheet,
    showToast,
    isMobile: () => document.body.classList.contains('rc-mobile'),
    openMenu: () => openSheet('menu'),
    toggle() {
      if (openSheetId) closeSheet();
      else openSheet('media');
    },
  };
}
