/**
 * Tutorials. Two layers, matching the reference onboarding: a five-step tour
 * that points at the control it is describing, and a gallery of guides you can
 * open any time from Help → Tutorials.
 *
 * The tour never blocks the editor: it dims the app, cuts a hole over the target
 * and parks a card above the tool rail. Seen state lives in localStorage so it
 * only runs itself once.
 */

import { icon } from './icons.js';

const SEEN_KEY = 'rizzcut.tour.v1';

const STEPS = [
  {
    id: 'trim',
    title: 'Cut with your thumb',
    body: 'Drag a clip to move it, or grab its white handle to trim. The yellow line is the playhead — everything snaps to it.',
    icon: 'split',
    targets: ['.panel__head--timeline', '.panel--timeline'],
  },
  {
    id: 'preview',
    title: 'What you see is what exports',
    body: 'The preview is the real renderer, not a thumbnail video. Tap the screen to play and pause the cut.',
    icon: 'play',
    targets: ['#play', '.monitor__bar'],
  },
  {
    id: 'text',
    title: 'Text that lands',
    body: 'Add a title at the playhead, then open Adjust to animate it in. Captions can be imported from SRT or VTT in one tap.',
    icon: 'text',
    targets: ['[data-rail="text"]', '[data-action="add-text"]'],
  },
  {
    id: 'sound',
    title: 'Give it a beat',
    body: 'Drop in music and sound effects from the library. Trim the audio clip exactly like a video clip.',
    icon: 'music',
    targets: ['[data-rail="audio"]', '[data-action="add-sound"]', '.panel--media'],
  },
  {
    id: 'export',
    title: 'Ship it',
    body: 'Pick the size and quality, then export. It records locally — no upload, no account, nothing leaves the phone.',
    icon: 'download',
    targets: ['#export'],
  },
];

const GUIDES = [
  { title: 'Basics: cut, trim, arrange', sub: 'Five steps · 40 seconds', icon: 'scissors', start: 0 },
  { title: 'Text and captions', sub: 'Titles, animations, SRT import', icon: 'text', start: 2 },
  { title: 'Sound and music', sub: 'Music beds, SFX, ducking', icon: 'music', start: 3 },
  { title: 'Export and share', sub: 'Sizes, frame rate, quality', icon: 'download', start: 4 },
  { title: 'Effects and looks', sub: 'Transitions, grades, GPU effects', icon: 'sparkle', sheet: 'inspector' },
  { title: 'Keyboard shortcuts', sub: 'Every shortcut on one screen', icon: 'grid', shortcuts: true },
];

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export function initTour({ onOpenSheet, onShortcuts }) {
  const root = el('div', 'rc-tour');
  root.hidden = true;
  root.innerHTML = `
    <div class="rc-tour__spot" hidden></div>
    <div class="rc-tour__card" role="dialog" aria-modal="false" aria-labelledby="rc-tour-title">
      <div class="rc-tour__head">
        <span class="rc-tour__icon" data-icon-slot></span>
        <h2 class="rc-tour__title" id="rc-tour-title"></h2>
        <button class="rc-tour__x" type="button" data-tour-close aria-label="Close tutorial">
          ${icon('close', 16)}
        </button>
      </div>
      <p class="rc-tour__body"></p>
      <div class="rc-tour__foot">
        <span class="rc-tour__count"></span>
        <button class="rc-tour__nav" type="button" data-tour-prev aria-label="Previous step">${icon('chevronLeft', 17)}</button>
        <button class="rc-tour__nav rc-tour__nav--next" type="button" data-tour-next>Next</button>
      </div>
    </div>
  `;
  document.body.append(root);

  const spot = root.querySelector('.rc-tour__spot');
  const card = root.querySelector('.rc-tour__card');
  const title = root.querySelector('.rc-tour__title');
  const body = root.querySelector('.rc-tour__body');
  const count = root.querySelector('.rc-tour__count');
  const iconSlot = root.querySelector('[data-icon-slot]');
  const prev = root.querySelector('[data-tour-prev]');
  const next = root.querySelector('[data-tour-next]');

  let index = 0;
  let active = false;

  function targetFor(step) {
    for (const selector of step.targets) {
      const node = document.querySelector(selector);
      if (node && node.getClientRects().length) return node;
    }
    return null;
  }

  function place() {
    const step = STEPS[index];
    const node = targetFor(step);
    if (!node) {
      spot.hidden = true;
      card.style.bottom = 'auto';
      card.style.top = 'auto';
      return;
    }
    const rect = node.getBoundingClientRect();
    spot.hidden = false;
    spot.style.top = `${Math.max(2, rect.top - 6)}px`;
    spot.style.left = `${Math.max(2, rect.left - 6)}px`;
    spot.style.width = `${Math.min(window.innerWidth - 4, rect.width + 12)}px`;
    spot.style.height = `${Math.min(window.innerHeight - 4, rect.height + 12)}px`;

    // Cards sit on the opposite side of the spotlight: above a low target, below
    // a high one — and if the target is so tall that neither side fits, they dock
    // above the tool rail rather than sliding off the top of the screen.
    const cardH = Math.max(card.offsetHeight || 180, 150);
    const gap = 16;
    const spaceAbove = rect.top - 8;
    const spaceBelow = window.innerHeight - rect.bottom - 8;
    if (spaceAbove >= cardH && spaceAbove >= spaceBelow) {
      card.style.bottom = `${window.innerHeight - rect.top + gap}px`;
      card.style.top = 'auto';
    } else if (spaceBelow >= cardH) {
      card.style.top = `${rect.bottom + gap}px`;
      card.style.bottom = 'auto';
    } else {
      card.style.top = 'auto';
      card.style.bottom = 'calc(150px + env(safe-area-inset-bottom, 0px))';
    }
    card.style.left = '12px';
    card.style.right = '12px';
  }

  function paint() {
    const step = STEPS[index];
    title.textContent = step.title;
    body.textContent = step.body;
    count.textContent = `${index + 1} of ${STEPS.length}`;
    iconSlot.innerHTML = icon(step.icon, 20);
    prev.disabled = index === 0;
    next.textContent = index === STEPS.length - 1 ? 'Done' : 'Next';
    next.classList.toggle('rc-tour__nav--done', index === STEPS.length - 1);
    place();
    card.focus?.({ preventScroll: true });
  }

  function start(at = 0) {
    index = Math.max(0, Math.min(STEPS.length - 1, at));
    active = true;
    root.hidden = false;
    paint();
    next.focus?.({ preventScroll: true });
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
  }

  function finish() {
    active = false;
    root.hidden = true;
    window.removeEventListener('resize', place);
    window.removeEventListener('scroll', place, true);
    try {
      localStorage.setItem(SEEN_KEY, '1');
    } catch {
      /* private mode: the tour simply offers itself again */
    }
  }

  next.addEventListener('click', () => {
    if (index >= STEPS.length - 1) finish();
    else {
      index += 1;
      paint();
    }
  });

  prev.addEventListener('click', () => {
    if (index === 0) return;
    index -= 1;
    paint();
  });

  root.querySelector('[data-tour-close]').addEventListener('click', finish);

  document.addEventListener('keydown', (event) => {
    if (!active) return;
    if (event.key === 'Escape') finish();
    else if (event.key === 'ArrowRight') next.click();
    else if (event.key === 'ArrowLeft') prev.click();
  });

  /* ------------------------------------------------------------------ gallery */

  const gallery = el('div', 'dialog');
  gallery.hidden = true;
  gallery.innerHTML = `
    <div class="dialog__backdrop" data-close></div>
    <div class="dialog__panel" role="dialog" aria-modal="true" aria-labelledby="rc-guides-title">
      <header class="dialog__head">
        <div>
          <h2 id="rc-guides-title">Tutorials</h2>
          <p>Pick a guide. Every one is short, and you can leave at any step.</p>
        </div>
        <button class="icon-btn" type="button" data-close aria-label="Close tutorials">${icon('close')}</button>
      </header>
      <div class="dialog__body">
        <div class="rc-guides" data-guides></div>
        <p class="insp-note" style="margin-top: 12px">
          RizzCut runs entirely on this device. Projects are JSON files, media stays where you imported it,
          and nothing is uploaded.
        </p>
      </div>
      <footer class="dialog__foot">
        <span class="dialog__note">Replay any guide as often as you like</span>
        <button class="btn" type="button" data-close>Close</button>
        <button class="btn btn--accent" type="button" data-replay>Start tour</button>
      </footer>
    </div>
  `;
  document.body.append(gallery);

  const list = gallery.querySelector('[data-guides]');
  for (const guide of GUIDES) {
    const button = el('button', 'rc-guide');
    button.type = 'button';
    const iconWrap = el('span', 'rc-guide__icon');
    iconWrap.innerHTML = icon(guide.icon, 18);
    const text = el('span', 'rc-guide__text');
    text.append(el('span', 'rc-guide__title', guide.title), el('span', 'rc-guide__sub', guide.sub));
    const go = el('span', 'rc-guide__go', '›');
    go.innerHTML = icon('chevronRight', 16);
    button.append(iconWrap, text, go);
    button.addEventListener('click', () => {
      closeGallery();
      if (guide.shortcuts) onShortcuts?.();
      else if (guide.sheet) onOpenSheet?.(guide.sheet);
      else start(guide.start);
    });
    list.append(button);
  }

  function openGallery() {
    gallery.hidden = false;
    gallery.querySelector('[data-replay]')?.focus?.({ preventScroll: true });
  }

  function closeGallery() {
    gallery.hidden = true;
  }

  for (const node of gallery.querySelectorAll('[data-close]')) {
    node.addEventListener('click', closeGallery);
  }
  gallery.querySelector('[data-replay]').addEventListener('click', () => {
    closeGallery();
    start(0);
  });
  gallery.addEventListener('click', (event) => {
    if (event.target === gallery) closeGallery();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !gallery.hidden) closeGallery();
  });

  function shouldAutoStart() {
    try {
      return localStorage.getItem(SEEN_KEY) !== '1';
    } catch {
      return false;
    }
  }

  return { start, openGallery, closeGallery, finish, shouldAutoStart };
}
