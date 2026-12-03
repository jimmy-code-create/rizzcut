/**
 * CapCut-style mobile inspector. Selecting a clip swaps the tool rail for a
 * context bar (Split · Volume · Speed · Fade · Style · Animation · More ·
 * Delete). Tapping one raises a compact panel with a big slider and a value —
 * never a grid of millisecond inputs. The full inspector is still one tap away
 * under More.
 *
 * All writes go through the document, so undo, validation and the timeline stay
 * in charge. Slider drags are one history entry, not one per pixel.
 */

import { icon } from './icons.js';

const SWATCHES = ['#f6f6f8', '#ffd60a', '#8b5cf6', '#22d3ee', '#ff6b6b', '#34d399', '#0b0b0e'];

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const pct = (value) => `${Math.round(value * 100)}%`;
const signed = (value) => `${value > 0 ? '+' : ''}${Math.round(value)}°`;

export function createQuickEdit({ getDoc, getLibrary, onMore, onStatus, isMobile }) {
  const bar = el('nav', 'qe-bar');
  bar.setAttribute('aria-label', 'Clip actions');
  bar.hidden = true;

  const panel = el('section', 'qe-panel');
  panel.hidden = true;
  panel.innerHTML = `
    <header class="qe-panel__head">
      <span class="qe-panel__title"></span>
      <button class="qe-panel__done" type="button">Done</button>
    </header>
    <div class="qe-panel__body"></div>
  `;

  document.body.append(bar, panel);

  const panelTitle = panel.querySelector('.qe-panel__title');
  const panelBody = panel.querySelector('.qe-panel__body');
  const done = panel.querySelector('.qe-panel__done');

  let action = null;
  let selectedId = null;
  let panelClipId = null;

  /* ------------------------------------------------------------------ helpers */

  function clip() {
    const doc = getDoc();
    return doc?.selection?.clip ?? null;
  }

  function report(result, fallback) {
    if (!result) return;
    onStatus?.(result.ok ? fallback : result.message, result.ok ? 'ok' : 'error');
  }

  function patch(next, record = true) {
    const doc = getDoc();
    const current = clip();
    if (!doc || !current) return;
    const result = doc.updateClip(current.id, next, record);
    if (!result.ok) onStatus?.(result.message, 'error');
  }

  function barButton(id, label, iconName, { accent = false } = {}) {
    const button = el('button', `qe-bar__btn${accent ? ' qe-bar__btn--accent' : ''}`);
    button.type = 'button';
    button.dataset.qe = id;
    button.innerHTML = `<span class="ic">${icon(iconName, 19)}</span><span>${label}</span>`;
    button.addEventListener('click', () => run(id));
    return button;
  }

  function run(id) {
    const doc = getDoc();
    const current = clip();
    if (!doc || !current) return;

    if (id === 'back') {
      doc.selectClip(null);
      return;
    }
    if (id === 'split') {
      const result = doc.splitClip(current.id, Math.round(docTime()));
      report(result, 'Split at the playhead');
      return;
    }
    if (id === 'duplicate') {
      report(doc.duplicateClip(current.id), 'Clip duplicated');
      return;
    }
    if (id === 'delete') {
      report(doc.deleteClip(current.id), 'Clip deleted');
      return;
    }
    if (id === 'more') {
      closePanel();
      onMore?.();
      return;
    }
    openPanel(id);
  }

  let playhead = 0;
  function docTime() {
    return playhead;
  }
  function setTime(ms) {
    playhead = ms;
  }

  /* --------------------------------------------------------------------- bar */

  function buildBar(current) {
    const type = current.type;
    bar.replaceChildren();

    const back = el('button', 'qe-bar__btn qe-bar__btn--back');
    back.type = 'button';
    back.innerHTML = `<span class="ic">${icon('close', 17)}</span>`;
    back.setAttribute('aria-label', 'Done editing this clip');
    back.addEventListener('click', () => getDoc().selectClip(null));
    bar.append(back);

    if (type === 'audio') {
      bar.append(
        barButton('split', 'Split', 'split'),
        barButton('volume', 'Volume', 'volume'),
        barButton('fade', 'Fade', 'adjust'),
        barButton('effects', 'Effects', 'sparkle'),
        barButton('delete', 'Delete', 'trash', { accent: true }),
        barButton('more', 'More', 'sliders'),
      );
    } else if (type === 'text') {
      bar.append(
        barButton('split', 'Split', 'split'),
        barButton('style', 'Style', 'text'),
        barButton('animation', 'Animate', 'sparkle'),
        barButton('transform', 'Position', 'adjust'),
        barButton('delete', 'Delete', 'trash', { accent: true }),
        barButton('more', 'More', 'sliders'),
      );
    } else {
      bar.append(
        barButton('split', 'Split', 'split'),
        barButton('speed', 'Speed', 'speed'),
        barButton('volume', 'Volume', 'volume'),
        barButton('transform', 'Transform', 'adjust'),
        barButton('effects', 'Effects', 'sparkle'),
        barButton('delete', 'Delete', 'trash', { accent: true }),
        barButton('more', 'More', 'sliders'),
      );
    }

    const active = activeAction();
    for (const node of bar.querySelectorAll('[data-qe]')) {
      node.classList.toggle('is-active', node.dataset.qe === active);
    }
  }

  function activeAction() {
    return panel.hidden ? null : action;
  }

  function sync() {
    const current = clip();
    const mobile = isMobile?.() ?? false;
    selectedId = current?.id ?? null;
    document.body.classList.toggle('rc-has-selection', Boolean(current) && mobile);

    if (!mobile || !current) {
      bar.hidden = true;
      closePanel();
      return;
    }
    bar.hidden = false;
    // A panel belongs to the clip it was opened for: close it when the
    // selection moves or disappears instead of editing the wrong clip.
    if (!panel.hidden && panelClipId !== current.id) closePanel();
    buildBar(current);
  }

  /* ------------------------------------------------------------------- panel */

  function openPanel(id) {
    const current = clip();
    if (!current) return;
    action = id;
    panelTitle.textContent = {
      volume: 'Volume',
      speed: 'Speed',
      fade: 'Fade',
      style: 'Text style',
      animation: 'Animation',
      transform: 'Transform',
      adjust: 'Transform',
      effects: 'Effects',
    }[id] ?? 'Edit';

    panelBody.replaceChildren();
    panel.hidden = false;
    panelClipId = current.id;
    buildBar(current);

    if (id === 'volume') buildVolume(current);
    else if (id === 'speed') buildSpeed(current);
    else if (id === 'fade') buildFade(current);
    else if (id === 'style') buildStyle(current);
    else if (id === 'animation') buildAnimation(current);
    else if (id === 'transform' || id === 'adjust') buildTransform(current);
    else if (id === 'effects') {
      closePanel();
      onMore?.();
    }
  }

  function closePanel() {
    panel.hidden = true;
    action = null;
    if (selectedId) {
      const current = clip();
      if (current) buildBar(current);
    }
  }

  done.addEventListener('click', closePanel);

  /* ---------------------------------------------------------------- controls */

  function slider({ label, value, min, max, step = 1, format = String, onInput }) {
    const wrap = el('div', 'qe-slider');
    const head = el('div', 'qe-slider__head');
    const name = el('span', 'qe-slider__label', label);
    const bubble = el('output', 'qe-slider__value', format(value));
    head.append(name, bubble);

    const input = el('input', 'qe-range');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    input.setAttribute('aria-label', label);

    input.addEventListener('pointerdown', () => getDoc()?.beginGesture?.());
    const apply = () => {
      const next = Number(input.value);
      bubble.textContent = format(next);
      onInput(next);
    };
    input.addEventListener('input', apply);
    const settle = () => {
      getDoc()?.endGesture?.();
    };
    input.addEventListener('change', settle);
    input.addEventListener('pointerup', settle);

    wrap.append(head, input);
    return wrap;
  }

  function chips({ label, options, value, onPick }) {
    const wrap = el('div', 'qe-chips');
    if (label) wrap.append(el('span', 'qe-chips__label', label));
    const row = el('div', 'qe-chips__row');
    for (const option of options) {
      const button = el('button', 'qe-chip');
      button.type = 'button';
      button.textContent = option.label;
      button.classList.toggle('is-active', String(option.value) === String(value));
      button.addEventListener('click', () => {
        onPick(option.value);
        for (const sibling of row.children) sibling.classList.remove('is-active');
        button.classList.add('is-active');
      });
      row.append(button);
    }
    wrap.append(row);
    return wrap;
  }

  function toggle({ label, checked, hint, onChange }) {
    const row = el('label', 'qe-toggle');
    const text = el('span', 'qe-toggle__text');
    text.append(el('span', 'qe-toggle__label', label));
    if (hint) text.append(el('span', 'qe-toggle__hint', hint));
    const input = el('input');
    input.type = 'checkbox';
    input.checked = Boolean(checked);
    input.addEventListener('change', () => onChange(input.checked));
    row.append(text, input);
    return row;
  }

  /* ----------------------------------------------------------------- volumes */

  function buildVolume(current) {
    if (current.type !== 'audio') {
      panelBody.append(
        toggle({
          label: 'Mute original audio',
          hint: 'The picture keeps playing, the captured sound is dropped',
          checked: Boolean(current.muted),
          onChange: (on) => patch({ muted: on }),
        }),
        el('p', 'qe-note', 'Per-clip volume is available on audio and music clips. Add a sound from Audio to mix under the video.'),
      );
      return;
    }

    const volume = Number(current.volume ?? 1);
    panelBody.append(
      slider({
        label: 'Clip volume',
        value: Math.round(volume * 100),
        min: 0,
        max: 200,
        step: 1,
        format: (v) => `${v}%`,
        onInput: (v) => patch({ volume: v / 100 }, false),
      }),
      chips({
        label: 'Presets',
        options: [
          { label: 'Mute', value: 0 },
          { label: '25%', value: 25 },
          { label: '50%', value: 50 },
          { label: '100%', value: 100 },
          { label: '150%', value: 150 },
        ],
        value: Math.round(volume * 100),
        onPick: (v) => patch({ volume: v / 100 }),
      }),
      toggle({
        label: 'Mute this clip',
        hint: 'Keeps the clip, silences it',
        checked: Boolean(current.muted),
        onChange: (on) => patch({ muted: on }),
      }),
    );
  }

  function buildSpeed(current) {
    const speed = Number(current.speed ?? 1);
    panelBody.append(
      chips({
        label: 'Speed',
        options: [
          { label: '0.3×', value: 0.3 },
          { label: '0.5×', value: 0.5 },
          { label: '1×', value: 1 },
          { label: '1.5×', value: 1.5 },
          { label: '2×', value: 2 },
          { label: '3×', value: 3 },
        ],
        value: speed,
        onPick: (v) => {
          patch({ speed: v });
          openPanel('speed');
        },
      }),
      slider({
        label: 'Fine',
        value: speed,
        min: 0.25,
        max: 4,
        step: 0.05,
        format: (v) => `${v.toFixed(2)}×`,
        onInput: (v) => patch({ speed: v }, false),
      }),
      el('p', 'qe-note', 'Speed changes how fast the source plays. The clip keeps its place on the timeline.'),
    );
  }

  function buildFade(current) {
    const fadeIn = Number(current.fadeIn ?? 0);
    const fadeOut = Number(current.fadeOut ?? 0);
    panelBody.append(
      slider({
        label: 'Fade in',
        value: fadeIn,
        min: 0,
        max: 2000,
        step: 50,
        format: (v) => (v ? `${(v / 1000).toFixed(2)} s` : 'Off'),
        onInput: (v) => patch({ fadeIn: v }, false),
      }),
      slider({
        label: 'Fade out',
        value: fadeOut,
        min: 0,
        max: 2000,
        step: 50,
        format: (v) => (v ? `${(v / 1000).toFixed(2)} s` : 'Off'),
        onInput: (v) => patch({ fadeOut: v }, false),
      }),
    );
  }

  function buildStyle(current) {
    const style = current.style ?? {};
    // Text size is stored as a fraction of the canvas height (0.02–0.35), so the
    // slider speaks in percent of frame height instead of raw pixels.
    const sizeFraction = Number(style.size ?? 0.06);
    panelBody.append(
      slider({
        label: 'Size',
        value: Math.round(sizeFraction * 1000) / 10,
        min: 2,
        max: 35,
        step: 0.5,
        format: (v) => `${v}% of frame`,
        onInput: (v) => patch({ style: { ...style, size: Math.max(0.02, Math.min(0.35, v / 100)) } }, false),
      }),
      chips({
        label: 'Weight',
        options: [
          { label: 'Regular', value: 400 },
          { label: 'Bold', value: 700 },
          { label: 'Black', value: 800 },
        ],
        value: style.weight ?? 700,
        onPick: (v) => patch({ style: { ...style, weight: v } }),
      }),
      chips({
        label: 'Align',
        options: [
          { label: 'Left', value: 'left' },
          { label: 'Centre', value: 'center' },
          { label: 'Right', value: 'right' },
        ],
        value: style.align ?? 'center',
        onPick: (v) => patch({ style: { ...style, align: v } }),
      }),
    );

    const colourWrap = el('div', 'qe-chips');
    colourWrap.append(el('span', 'qe-chips__label', 'Colour'));
    const row = el('div', 'qe-chips__row qe-swatches');
    const currentColour = String(style.color ?? '#f6f6f8').toLowerCase();
    for (const colour of SWATCHES) {
      const swatch = el('button', 'qe-swatch');
      swatch.type = 'button';
      swatch.style.background = colour;
      swatch.setAttribute('aria-label', `Colour ${colour}`);
      swatch.classList.toggle('is-active', colour === currentColour);
      swatch.addEventListener('click', () => {
        patch({ style: { ...style, color: colour } });
        for (const sibling of row.children) sibling.classList.remove('is-active');
        swatch.classList.add('is-active');
      });
      row.append(swatch);
    }
    colourWrap.append(row);
    panelBody.append(colourWrap);
  }

  function buildAnimation(current) {
    const doc = getDoc();
    const library = getLibrary?.() ?? null;
    const assets = (library?.assets ?? []).filter((asset) => asset.category === 'text-animation');
    const currentAsset = current.animateIn?.asset ?? null;

    const row = el('div', 'qe-chips');
    row.append(el('span', 'qe-chips__label', 'Entrance'));
    const scroller = el('div', 'qe-chips__row qe-chips__row--wrap');

    const none = el('button', 'qe-chip');
    none.type = 'button';
    none.textContent = 'None';
    none.classList.toggle('is-active', !currentAsset);
    none.addEventListener('click', () => {
      doc.setAnimation(current.id, 'animateIn', null);
      openPanel('animation');
    });
    scroller.append(none);

    for (const asset of assets.slice(0, 12)) {
      const button = el('button', 'qe-chip');
      button.type = 'button';
      button.textContent = asset.name;
      button.classList.toggle('is-active', asset.id === currentAsset);
      button.addEventListener('click', () => {
        doc.setAnimation(current.id, 'animateIn', asset.id, asset.indexEntry?.duration?.default);
        openPanel('animation');
      });
      scroller.append(button);
    }
    row.append(scroller);
    panelBody.append(row);
    panelBody.append(el('p', 'qe-note', 'Animations are written as keyframes, so you can still edit them in More → Motion graphics.'));
  }

  function buildTransform(current) {
    const transform = current.transform ?? {};
    const scale = Number(transform.scale ?? 1);
    const rotate = Number(transform.rotate ?? 0);
    panelBody.append(
      slider({
        label: 'Size',
        value: Math.round(scale * 100),
        min: 10,
        max: 300,
        step: 1,
        format: (v) => `${v}%`,
        onInput: (v) => patch({ transform: { ...transform, scale: v / 100 } }, false),
      }),
      slider({
        label: 'Rotate',
        value: rotate,
        min: -180,
        max: 180,
        step: 1,
        format: signed,
        onInput: (v) => patch({ transform: { ...transform, rotate: v } }, false),
      }),
      slider({
        label: 'Opacity',
        value: Math.round(Number(current.opacity ?? 1) * 100),
        min: 0,
        max: 100,
        step: 1,
        format: (v) => `${v}%`,
        onInput: (v) => patch({ opacity: v / 100 }, false),
      }),
      el('p', 'qe-note', 'Drag the clip directly on the preview to move it.'),
    );
  }

  /* ------------------------------------------------------------------- wiring */

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (!panel.hidden) closePanel();
  });

  return {
    sync,
    setTime,
    open: openPanel,
    close: closePanel,
    isOpen: () => !panel.hidden,
  };
}
