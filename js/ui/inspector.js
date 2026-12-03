/**
 * Inspector: project settings when nothing is selected, clip properties when a
 * clip is. Every control writes through the document, so an edit either lands
 * as a valid timeline or is rejected with the validator's reason.
 */

import {
  CANVAS_SIZES, CURVE_CHANNELS, FONT_VALUES, HSL_BAND_KEYS, WHEEL_BANDS, WEIGHT_VALUES,
} from '../timeline/validate.js';
import { sampleClipProps } from '../timeline/model.js';
import { EFFECTS, EFFECT_BY_ID, EFFECT_GROUPS, MAX_EFFECTS, effectDefaults } from '../render/effect-catalog.js';
import { LOOKS, activeLook, lookPatch, lookSwatch } from '../render/looks.js';
import { MOTION_PRESETS, applyMotion } from '../render/motion.js';
import { icon } from './icons.js';

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const TEXTURE = { text: 'Text', video: 'Video', image: 'Image', audio: 'Audio' };

const PRESET_FONTS = {
  sans: 'var(--sans)',
  serif: 'Georgia, serif',
  mono: 'var(--mono)',
  condensed: 'Arial Narrow, Impact, sans-serif',
};

const STYLE_PRESETS = [
  { name: 'Editorial', style: { font: 'serif', weight: 500, lineHeight: 1.02, color: '#F2EFE8' } },
  { name: 'Brutalist', style: { font: 'condensed', weight: 900, lineHeight: 0.9, color: '#F2C14E' } },
  { name: 'Terminal', style: { font: 'mono', weight: 500, lineHeight: 1.1, color: '#C8FF5A' } },
  { name: 'Cinema', style: { font: 'sans', weight: 300, lineHeight: 1.3, color: '#F2EFE8' } },
  { name: 'Signal', style: { font: 'sans', weight: 800, lineHeight: 1, color: '#4D9DFF' } },
];


const MASK_PRESETS = [
  { name: 'Left half', mask: { shape: 'rect', x: 0, y: 0, w: 0.5, h: 1, feather: 0.01 } },
  { name: 'Right half', mask: { shape: 'rect', x: 0.5, y: 0, w: 0.5, h: 1, feather: 0.01 } },
  { name: 'Top half', mask: { shape: 'rect', x: 0, y: 0, w: 1, h: 0.5, feather: 0.01 } },
  { name: 'Circle', mask: { shape: 'ellipse', x: 0.25, y: 0.15, w: 0.5, h: 0.7, feather: 0.06 } },
  { name: 'Diagonal', mask: { shape: 'polygon', x: 0, y: 0, w: 1, h: 1, feather: 0.02, points: [[0, 0], [1, 0], [0, 1]] } },
];

const SPEED_RAMPS = [
  { name: 'Slow to fast', list: [{ t: 0, v: 0.4 }, { t: 2000, v: 2 }] },
  { name: 'Fast to slow', list: [{ t: 0, v: 2 }, { t: 2000, v: 0.35 }] },
  { name: 'Freeze then go', list: [{ t: 0, v: 0.05 }, { t: 500, v: 0.05 }, { t: 1200, v: 1 }] },
];

const BLEND_OPTIONS = [
  ['normal', 'Normal'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['overlay', 'Overlay'],
  ['darken', 'Darken'], ['lighten', 'Lighten'], ['color-dodge', 'Colour dodge'], ['color-burn', 'Colour burn'],
  ['hard-light', 'Hard light'], ['soft-light', 'Soft light'], ['difference', 'Difference'], ['exclusion', 'Exclusion'],
];

const KEYFRAME_LABELS = {
  opacity: 'Opacity',
  volume: 'Volume',
  x: 'Position X',
  y: 'Position Y',
  scale: 'Scale',
  rotate: 'Rotation',
  speed: 'Speed',
};

// Which keyframe property the panel is focused on. Kept outside the build so the
// choice survives the rebuild that every edit triggers.
let keyframeProp = 'scale';
let curveChannel = 'master';
let hslBand = 'reds';

const WHEEL_LABELS = { shadows: 'Shadows', midtones: 'Midtones', highlights: 'Highlights' };
const BAND_LABELS = {
  reds: 'Reds', yellows: 'Yellows', greens: 'Greens',
  cyans: 'Cyans', blues: 'Blues', magentas: 'Magentas',
};

// Replacing the panel removes focused fields, and browsers may fire `change`
// after removal. Every field remembers which inspector build it belongs to, so
// a late event from a replaced panel can never write to the document.
let inspectorBuild = 0;

/* -------------------------------------------------------------------------- */
/* controls                                                                   */
/* -------------------------------------------------------------------------- */

function numberInput(value, { min, max, step = 1, unit }, onCommit) {
  const build = inspectorBuild;
  const wrap = el('span', 'inp-wrap');
  const input = el('input', 'inp inp--num');
  input.type = 'number';
  input.value = String(value);
  if (min !== undefined) input.min = String(min);
  if (max !== undefined) input.max = String(max);
  input.step = String(step);
  input.addEventListener('change', () => {
    if (build !== inspectorBuild) return;
    const next = Number(input.value);
    if (!Number.isFinite(next)) {
      input.value = String(value);
      return;
    }
    onCommit(next);
  });
  wrap.append(input);
  if (unit) wrap.append(el('span', 'inp-unit', unit));
  return wrap;
}

function textInput(value, onCommit, { multiline = false, maxLength, placeholder } = {}) {
  const build = inspectorBuild;
  const input = el(multiline ? 'textarea' : 'input', multiline ? 'inp inp--area' : 'inp');
  if (multiline) input.rows = 3;
  else input.type = 'text';
  input.value = value ?? '';
  if (maxLength) input.maxLength = maxLength;
  if (placeholder) input.placeholder = placeholder;
  input.addEventListener('keydown', (event) => {
    if (!multiline && event.key === 'Enter') {
      event.preventDefault();
      input.blur();
    }
  });
  input.addEventListener('change', () => {
    if (build !== inspectorBuild) return;
    onCommit(input.value);
  });
  return input;
}

function selectInput(value, options, onCommit) {
  const build = inspectorBuild;
  const select = el('select', 'inp inp--select');
  for (const option of options) {
    const node = el('option', null, option.label);
    node.value = String(option.value);
    if (String(option.value) === String(value)) node.selected = true;
    select.append(node);
  }
  select.addEventListener('change', () => {
    if (build !== inspectorBuild) return;
    onCommit(select.value);
  });
  return select;
}

function segment(options, value, onPick) {
  const wrap = el('div', 'seg');
  for (const option of options) {
    const button = el('button', 'seg__btn', option.label);
    button.type = 'button';
    if (String(option.value) === String(value)) button.classList.add('is-active');
    button.addEventListener('click', () => onPick(option.value));
    wrap.append(button);
  }
  return wrap;
}

function hexToHsl(hex) {
  const raw = String(hex || '#000000').replace('#', '');
  const r = (parseInt(raw.slice(0, 2), 16) || 0) / 255;
  const g = (parseInt(raw.slice(2, 4), 16) || 0) / 255;
  const b = (parseInt(raw.slice(4, 6), 16) || 0) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: l * 100 };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: (h / 6) * 360, s: s * 100, l: l * 100 };
}

function hslToHex(h, s, l) {
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const light = Math.max(0, Math.min(100, l)) / 100;
  const k = (n) => (n + h / 30) % 12;
  const a = sat * Math.min(light, 1 - light);
  const f = (n) => light - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const to = (v) => Math.round(v * 255).toString(16).padStart(2, '0');
  return `#${to(f(0))}${to(f(8))}${to(f(4))}`.toUpperCase();
}

const COLOR_PALETTE = ['#FFFFFF', '#0B1026', '#FF5A4E', '#FF9A3C', '#FFD166', '#8CE99A', '#4FD6A8', '#22D3EE', '#4C7DFF', '#A78BFA', '#FF7AB6', '#7C8798'];

function colorInput(value, onPick) {
  const build = inspectorBuild;
  const initial = /^#[0-9a-fA-F]{6}$/.test(String(value)) ? String(value).toUpperCase() : '#FFFFFF';
  const state = hexToHsl(initial);
  const details = el('details', 'color-pro');
  const summary = el('summary', 'color-pro__summary');
  const swatch = el('span', 'color-pro__swatch');
  swatch.style.background = initial;
  const hexLabel = el('span', 'color-pro__hex', initial);
  summary.append(swatch, hexLabel);
  details.append(summary);

  const panel = el('div', 'color-pro__panel');
  const preview = el('div', 'color-pro__preview');
  const previewSwatch = el('span', 'color-pro__big');
  const native = el('input', 'color-pro__native');
  native.type = 'color';
  native.value = initial.toLowerCase();
  native.setAttribute('aria-label', 'System colour picker');
  const hexInput = el('input', 'color-pro__input');
  hexInput.type = 'text';
  hexInput.value = initial;
  hexInput.maxLength = 7;
  hexInput.setAttribute('aria-label', 'Hex colour');

  const commit = (hex) => {
    if (build !== inspectorBuild) return;
    if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return;
    onPick(hex.toUpperCase());
  };
  const show = () => {
    const hex = hslToHex(state.h, state.s, state.l);
    previewSwatch.style.background = hex;
    hexLabel.textContent = hex;
    swatch.style.background = hex;
    native.value = hex.toLowerCase();
    hexInput.value = hex;
    return hex;
  };

  const slider = (label, key, min, max, unit) => {
    const row = el('label', 'color-pro__slider');
    const head = el('span', 'color-pro__slider-head');
    const output = el('span', 'color-pro__slider-value', `${Math.round(state[key])}${unit}`);
    head.append(el('span', null, label), output);
    const input = el('input', 'range');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = '1';
    input.value = String(Math.round(state[key]));
    input.addEventListener('input', () => {
      state[key] = Number(input.value);
      output.textContent = `${Math.round(state[key])}${unit}`;
      show();
    });
    input.addEventListener('change', () => commit(show()));
    row.append(head, input);
    return row;
  };

  const previewRow = el('div', 'color-pro__preview-row');
  previewRow.append(previewSwatch, native, hexInput);
  preview.append(previewRow);
  panel.append(preview);
  panel.append(
    slider('Hue', 'h', 0, 360, '°'),
    slider('Saturation', 's', 0, 100, '%'),
    slider('Lightness', 'l', 0, 100, '%'),
  );

  const palette = el('div', 'color-pro__palette');
  for (const color of COLOR_PALETTE) {
    const button = el('button', 'color-pro__chip');
    button.type = 'button';
    button.style.background = color;
    button.title = color;
    button.setAttribute('aria-label', `Use ${color}`);
    button.addEventListener('click', () => {
      const next = hexToHsl(color);
      state.h = next.h; state.s = next.s; state.l = next.l;
      show();
      commit(color);
    });
    palette.append(button);
  }
  panel.append(palette);

  if (typeof window !== 'undefined' && 'EyeDropper' in window) {
    const dropper = el('button', 'color-pro__dropper', 'Pick from screen');
    dropper.type = 'button';
    dropper.addEventListener('click', async () => {
      try {
        const result = await new window.EyeDropper().open();
        if (!result?.sRGBHex) return;
        const next = hexToHsl(result.sRGBHex);
        state.h = next.h; state.s = next.s; state.l = next.l;
        show();
        commit(result.sRGBHex);
      } catch {
        // The user cancelled; leave the current colour alone.
      }
    });
    panel.append(dropper);
  }

  native.addEventListener('change', () => {
    const next = hexToHsl(native.value);
    state.h = next.h; state.s = next.s; state.l = next.l;
    show();
    commit(native.value);
  });
  hexInput.addEventListener('change', () => {
    let raw = hexInput.value.trim();
    if (!raw.startsWith('#')) raw = `#${raw}`;
    if (!/^#[0-9a-fA-F]{6}$/.test(raw)) {
      hexInput.value = hexLabel.textContent;
      return;
    }
    const next = hexToHsl(raw);
    state.h = next.h; state.s = next.s; state.l = next.l;
    show();
    commit(raw);
  });

  details.append(panel);
  show();
  return details;
}

function field(label, control, hint) {
  const row = el('div', 'field');
  row.append(el('span', 'field__label', label), control);
  const input = control?.matches?.('input, select, textarea')
    ? control
    : control?.querySelector?.('input, select, textarea');
  if (input && !input.getAttribute('aria-label') && !input.id) input.setAttribute('aria-label', label);
  if (hint) row.append(el('span', 'field__hint', hint));
  return row;
}

function section(title, meta) {
  const wrap = el('section', 'insp');
  const head = el('header', 'insp__head');
  head.append(el('h3', 'insp__title', title));
  if (meta) head.append(el('span', 'insp__meta', meta));
  wrap.append(head);
  const body = el('div', 'insp__body');
  wrap.append(body);
  return { wrap, body };
}

function actionButton(label, iconName, onClick, tone) {
  const button = el('button', `btn btn--sm${tone ? ` btn--${tone}` : ''}`);
  button.type = 'button';
  if (iconName) button.innerHTML = icon(iconName, 13);
  button.append(el('span', null, label));
  button.addEventListener('click', onClick);
  return button;
}

/** A slider with a live readout. Commits on release, so dragging is one undo step. */
function rangeField(label, value, { min, max, step = 0.01, format }, onCommit) {
  const build = inspectorBuild;
  const row = el('div', 'field field--range');
  const head = el('div', 'range__head');
  const shown = (next) => (format ? format(next) : String(Math.round(next * 100) / 100));
  const readout = el('span', 'range__value', shown(value));
  head.append(el('span', 'field__label', label), readout);
  const input = el('input', 'range');
  input.type = 'range';
  input.setAttribute('aria-label', label);
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);
  input.setAttribute('aria-label', label);
  input.addEventListener('input', () => {
    readout.textContent = shown(Number(input.value));
  });
  input.addEventListener('change', () => {
    if (build !== inspectorBuild) return;
    onCommit(Number(input.value));
  });
  row.append(head, input);
  return row;
}

/* -------------------------------------------------------------------------- */
/* colour widgets                                                             */
/* -------------------------------------------------------------------------- */

const SVG_NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs) => {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
};

/**
 * A draggable tone curve. Points are [x, y] in 0..1; the SVG is square so the
 * handles stay circular. Drag redraws locally and commits once, so a drag is a
 * single undo step and the inspector is not rebuilt mid-gesture.
 */
function curveEditor(points, onCommit) {
  const build = inspectorBuild;
  let list = points.map(([x, y]) => [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))]);
  list.sort((a, b) => a[0] - b[0]);

  const svg = svgEl('svg', { viewBox: '0 0 100 100', class: 'curve', role: 'img', 'aria-label': 'Tone curve editor' });
  const grid = svgEl('g', { class: 'curve__grid' });
  for (let i = 1; i < 4; i += 1) {
    grid.append(svgEl('line', { x1: 0, y1: i * 25, x2: 100, y2: i * 25 }));
    grid.append(svgEl('line', { x1: i * 25, y1: 0, x2: i * 25, y2: 100 }));
  }
  grid.append(svgEl('line', { x1: 0, y1: 100, x2: 100, y2: 0, class: 'curve__diagonal' }));
  const path = svgEl('path', { class: 'curve__path' });
  const dots = svgEl('g', { class: 'curve__dots' });
  svg.append(grid, path, dots);

  function paint() {
    path.setAttribute('d', list.map(([x, y], index) => `${index ? 'L' : 'M'}${(x * 100).toFixed(2)} ${(100 - y * 100).toFixed(2)}`).join(' '));
    dots.replaceChildren();
    list.forEach(([x, y], index) => {
      const dot = svgEl('circle', {
        cx: (x * 100).toFixed(2), cy: (100 - y * 100).toFixed(2), r: 2.4, class: 'curve__dot', tabindex: 0,
      });
      dot.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        event.stopPropagation();
        drag = index;
        svg.setPointerCapture?.(event.pointerId);
      });
      dot.addEventListener('dblclick', (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (list.length <= 2) return;
        list.splice(index, 1);
        paint();
        if (build === inspectorBuild) onCommit(list.map((point) => [...point]));
      });
      dots.append(dot);
    });
  }

  let drag = null;
  let moved = false;
  svg.addEventListener('pointermove', (event) => {
    if (drag === null) return;
    const rect = svg.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, 1 - (event.clientY - rect.top) / rect.height));
    const minX = drag === 0 ? 0 : list[drag - 1][0] + 0.004;
    const maxX = drag === list.length - 1 ? 1 : list[drag + 1][0] - 0.004;
    list[drag] = [Math.min(maxX, Math.max(minX, x)), y];
    moved = true;
    paint();
  });
  const endDrag = (event) => {
    if (drag === null) return;
    drag = null;
    svg.releasePointerCapture?.(event.pointerId);
    if (!moved) return;
    moved = false;
    if (build !== inspectorBuild) return;
    onCommit(list.map(([x, y]) => [Number(x.toFixed(4)), Number(y.toFixed(4))]));
  };
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', endDrag);
  svg.addEventListener('pointerdown', (event) => {
    if (drag !== null) return;
    if (event.target.closest?.('.curve__dot')) return;
    if (list.length >= 10) return;
    const rect = svg.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, 1 - (event.clientY - rect.top) / rect.height));
    list.push([x, y]);
    list.sort((a, b) => a[0] - b[0]);
    paint();
    if (build === inspectorBuild) onCommit(list.map((point) => [...point]));
  });

  paint();
  return svg;
}

/** A lift/gamma/gain puck: drag inside the wheel, luma slider underneath. */
function wheelPad(label, wheel, onCommit) {
  const build = inspectorBuild;
  const value = { x: wheel?.x ?? 0, y: wheel?.y ?? 0, l: wheel?.l ?? 0 };
  const cell = el('div', 'wheel-cell');
  const pad = el('div', 'wheel-pad');
  pad.setAttribute('role', 'slider');
  pad.setAttribute('aria-label', `${label} colour wheel`);
  pad.tabIndex = 0;
  const puck = el('span', 'wheel-puck');
  pad.append(puck);
  const place = () => {
    puck.style.left = `${50 + value.x * 45}%`;
    puck.style.top = `${50 - value.y * 45}%`;
    pad.setAttribute('aria-valuetext', `${LABEL_DIRECTION(value)}`);
  };
  const commit = () => {
    if (build === inspectorBuild) onCommit({ ...value });
  };
  const move = (event) => {
    const rect = pad.getBoundingClientRect();
    let dx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    let dy = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
    const length = Math.hypot(dx, dy);
    if (length > 1) {
      dx /= length;
      dy /= length;
    }
    value.x = Number(dx.toFixed(3));
    value.y = Number(dy.toFixed(3));
    place();
  };
  let dragging = false;
  pad.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    dragging = true;
    pad.setPointerCapture?.(event.pointerId);
    move(event);
  });
  pad.addEventListener('pointermove', (event) => {
    if (dragging) move(event);
  });
  const stop = (event) => {
    if (!dragging) return;
    dragging = false;
    pad.releasePointerCapture?.(event.pointerId);
    commit();
  };
  pad.addEventListener('pointerup', stop);
  pad.addEventListener('pointercancel', stop);
  pad.addEventListener('dblclick', () => {
    value.x = 0;
    value.y = 0;
    place();
    commit();
  });
  pad.addEventListener('keydown', (event) => {
    const step = event.shiftKey ? 0.1 : 0.02;
    if (event.key === 'ArrowLeft') value.x -= step;
    else if (event.key === 'ArrowRight') value.x += step;
    else if (event.key === 'ArrowUp') value.y += step;
    else if (event.key === 'ArrowDown') value.y -= step;
    else return;
    event.preventDefault();
    value.x = Math.max(-1, Math.min(1, value.x));
    value.y = Math.max(-1, Math.min(1, value.y));
    place();
    commit();
  });
  place();
  cell.append(el('span', 'wheel-label', label), pad);
  cell.append(rangeField('Luma', value.l, {
    min: -0.5, max: 0.5, step: 0.01, format: (v) => v.toFixed(2),
  }, (l) => {
    value.l = l;
    commit();
  }));
  return cell;
}

function LABEL_DIRECTION(value) {
  const angle = Math.atan2(value.y, value.x);
  const hue = ((angle / (Math.PI * 2)) * 360 + 360) % 360;
  const strength = Math.round(Math.min(1, Math.hypot(value.x, value.y)) * 100);
  return `${Math.round(hue)}° · ${strength}%`;
}

/** Histogram plus vectorscope, sampled from the program monitor. */
function drawScopes(histCanvas, vecCanvas, frame) {
  const sample = document.createElement('canvas');
  sample.width = 192;
  sample.height = 108;
  const sctx = sample.getContext('2d', { willReadFrequently: true });
  sctx.drawImage(frame, 0, 0, sample.width, sample.height);
  let data;
  try {
    data = sctx.getImageData(0, 0, sample.width, sample.height).data;
  } catch {
    return;
  }

  const hctx = histCanvas.getContext('2d');
  const { width, height } = histCanvas;
  hctx.clearRect(0, 0, width, height);
  hctx.fillStyle = '#070d18';
  hctx.fillRect(0, 0, width, height);
  const bins = 64;
  const channels = [new Float32Array(bins), new Float32Array(bins), new Float32Array(bins)];
  for (let i = 0; i < data.length; i += 4) {
    channels[0][Math.min(bins - 1, data[i] >> 2)] += 1;
    channels[1][Math.min(bins - 1, data[i + 1] >> 2)] += 1;
    channels[2][Math.min(bins - 1, data[i + 2] >> 2)] += 1;
  }
  let max = 1;
  for (const list of channels) for (const count of list) max = Math.max(max, count);
  hctx.globalCompositeOperation = 'lighter';
  const colors = ['rgba(255,84,84,0.8)', 'rgba(90,255,150,0.7)', 'rgba(90,150,255,0.8)'];
  channels.forEach((list, channel) => {
    hctx.fillStyle = colors[channel];
    list.forEach((count, index) => {
      const bar = (count / max) * (height - 6);
      hctx.fillRect((index / bins) * width, height - bar, Math.ceil(width / bins), bar);
    });
  });
  hctx.globalCompositeOperation = 'source-over';
  hctx.strokeStyle = 'rgba(120,150,190,0.25)';
  hctx.beginPath();
  for (let i = 1; i < 4; i += 1) {
    hctx.moveTo((i * width) / 4, 0);
    hctx.lineTo((i * width) / 4, height);
  }
  hctx.stroke();

  const vctx = vecCanvas.getContext('2d');
  const size = vecCanvas.width;
  vctx.clearRect(0, 0, size, size);
  vctx.fillStyle = '#070d18';
  vctx.fillRect(0, 0, size, size);
  vctx.strokeStyle = 'rgba(120,150,190,0.3)';
  vctx.beginPath();
  vctx.arc(size / 2, size / 2, size / 2 - 4, 0, Math.PI * 2);
  vctx.moveTo(size / 2, 4);
  vctx.lineTo(size / 2, size - 4);
  vctx.moveTo(4, size / 2);
  vctx.lineTo(size - 4, size / 2);
  vctx.stroke();
  const scale = (size / 2 - 7) * 1.5;
  for (let i = 0; i < data.length; i += 12) {
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    const u = (b - y) * 0.565;
    const v = (r - y) * 0.713;
    const x = size / 2 + u * scale;
    const py = size / 2 - v * scale;
    if (x < 2 || x > size - 2 || py < 2 || py > size - 2) continue;
    vctx.fillStyle = `rgba(190,225,255,${(0.08 + y * 0.22).toFixed(3)})`;
    vctx.fillRect(x, py, 1.2, 1.2);
  }
}

function formatSigned(value, digits = 2) {
  const rounded = Number(value.toFixed(digits));
  return `${rounded > 0 ? '+' : ''}${rounded}`;
}

function formatPercent(value) {
  return `${Math.round(value * 100)}%`;
}

/* -------------------------------------------------------------------------- */
/* inspector                                                                  */
/* -------------------------------------------------------------------------- */

export function createInspector({
  root,
  project,
  clip,
  track,
  library,
  doc,
  getTime,
  getFrame,
  onStatus,
  onSave,
  onNewProject,
}) {
  inspectorBuild += 1;
  root.replaceChildren();
  if (!project) {
    root.append(el('p', 'insp-empty', 'No project loaded.'));
    return;
  }

  function report(result, message) {
    if (result?.ok) onStatus?.({ tone: 'ok', message });
    else onStatus?.({ tone: 'error', message: result?.message ?? 'That edit was rejected' });
  }

  const animations = library.assets.filter((asset) => asset.category === 'text-animation');
  const transitions = library.assets.filter((asset) => asset.category === 'transition');

  /* ------------------------------------------------------------------ project */

  function renderProject() {
    const head = el('div', 'insp-project');
    head.append(el('span', 'eyebrow', 'Sequence'));
    head.append(el('h2', 'insp-project__name', project.name));
    head.append(el('p', 'insp-project__id', `${project.id} · ${doc.source || 'unsaved'}`));
    root.append(head);

    const settings = section('Project settings');
    settings.body.append(
      field('Name', textInput(project.name, (value) => {
        report(doc.setProjectSettings({ name: value }), 'Project renamed');
      }, { maxLength: 120 })),
      field('Format', segment([
        { value: '16:9', label: '16:9' },
        { value: '9:16', label: '9:16' },
        { value: '1:1', label: '1:1' },
        { value: '4:5', label: '4:5' },
      ], project.canvas.aspect, (aspect) => {
        report(doc.setProjectSettings({ aspect }), `Canvas set to ${aspect}`);
      }), 'Positions are normalized, so switching format keeps the layout.'),
    );

    const grid = el('div', 'insp-grid');
    grid.append(
      field('Frame rate', selectInput(project.canvas.fps, [
        { value: 24, label: '24 fps' },
        { value: 25, label: '25 fps' },
        { value: 30, label: '30 fps' },
        { value: 50, label: '50 fps' },
        { value: 60, label: '60 fps' },
      ], (fps) => {
        report(doc.setProjectSettings({ fps: Number(fps) }), `Frame rate ${fps} fps`);
      })),
      field('Duration', numberInput(project.duration, { min: 500, max: 600000, step: 100, unit: 'ms' }, (duration) => {
        report(doc.setProjectSettings({ duration }), `Sequence ${duration} ms`);
      })),
    );
    settings.body.append(grid);

    const swatches = el('div', 'bg-row');
    for (const hex of ['#07070B', '#0B0B12', '#101820', '#141014', '#0E1512']) {
      const button = el('button', 'bg-swatch');
      button.type = 'button';
      button.style.background = hex;
      button.title = hex;
      if (project.canvas.background.toUpperCase() === hex) button.classList.add('is-active');
      button.addEventListener('click', () => {
        report(doc.setProjectSettings({ background: hex }), `Background ${hex}`);
      });
      swatches.append(button);
    }
    settings.body.append(field('Background', swatches));
    settings.body.append(field('Custom', colorInput(project.canvas.background, (hex) => {
      report(doc.setProjectSettings({ background: hex }), `Background ${hex}`);
    })));
    root.append(settings.wrap);

    const info = section('Sequence stats');
    const stats = el('dl', 'stats');
    const rows = [
      ['Canvas', `${project.canvas.aspect} · ${CANVAS_SIZES[project.canvas.aspect]?.width ?? 1920} × ${CANVAS_SIZES[project.canvas.aspect]?.height ?? 1080}`],
      ['Length', `${(project.duration / 1000).toFixed(2)} s`],
      ['Tracks', String(project.tracks.length)],
      ['Clips', String(doc.clipCount)],
      ['Media', String(project.media?.length ?? 0)],
      ['Validator', doc.validation.ok ? `${doc.validation.warnings.length} warning${doc.validation.warnings.length === 1 ? '' : 's'}` : 'errors'],
    ];
    for (const [key, value] of rows) {
      const row = el('div');
      row.append(el('dt', null, key), el('dd', null, value));
      stats.append(row);
    }
    info.body.append(stats);
    root.append(info.wrap);

    if (!doc.validation.ok) {
      const problems = section('Problems', String(doc.validation.errors.length));
      const list = el('ul', 'problems');
      for (const error of doc.validation.errors.slice(0, 5)) {
        list.append(el('li', null, `${error.path || 'project'}: ${error.message}`));
      }
      problems.body.append(list);
      root.append(problems.wrap);
    }

    const actions = section('Project file');
    actions.body.append(el('p', 'insp-note', 'The project is a JSON file. Save it, reopen it here, or hand it to another tool.'));
    const row = el('div', 'btn-row');
    row.append(
      actionButton('Save JSON', 'download', () => onSave?.(), 'accent'),
      actionButton('New project…', 'plus', () => onNewProject?.()),
    );
    actions.body.append(row);
    root.append(actions.wrap);
  }

  /* --------------------------------------------------------------------- clip */

  function renderClip() {
    const head = el('div', 'insp-clip');
    const tag = el('span', 'insp-clip__tag', TEXTURE[clip.type] ?? clip.type);
    tag.dataset.type = clip.type;
    const sourceItem = (project.media ?? []).find((entry) => entry.id === clip.media);
    const title = el('div', 'insp-clip__title');
    title.append(el('strong', null, clip.type === 'text'
      ? String(clip.text).split('\n')[0]
      : clip.type === 'audio'
        ? (library.byId.get(clip.sound?.asset)?.name ?? 'Sound')
        : (sourceItem?.name ?? clip.media ?? clip.id)));
    title.append(el('span', 'insp-clip__id', `${clip.id} · ${track.name}`));

    const tools = el('div', 'insp-clip__tools');
    const duplicate = el('button', 'icon-btn');
    duplicate.type = 'button';
    duplicate.title = 'Duplicate clip (Ctrl+D)';
    duplicate.innerHTML = icon('copy', 14);
    duplicate.addEventListener('click', () => report(doc.duplicateClip(clip.id), 'Clip duplicated'));
    const remove = el('button', 'icon-btn icon-btn--danger');
    remove.type = 'button';
    remove.title = 'Delete clip (Del)';
    remove.innerHTML = icon('trash', 14);
    remove.addEventListener('click', () => report(doc.deleteClip(clip.id), 'Clip deleted'));
    tools.append(duplicate, remove);
    head.append(tag, title, tools);
    root.append(head);

    const timing = section('Timing', clip.type === 'audio' ? 'Audio' : 'Clip');
    const timingGrid = el('div', 'insp-grid');
    timingGrid.append(
      field('Start', numberInput(clip.start, { min: 0, max: project.duration, step: 50, unit: 'ms' }, (start) => {
        report(doc.updateClip(clip.id, { start }), 'Clip moved');
      })),
      field('Duration', numberInput(clip.duration, { min: 100, max: project.duration, step: 50, unit: 'ms' }, (duration) => {
        report(doc.updateClip(clip.id, { duration }), 'Clip duration changed');
      })),
    );
    timing.body.append(timingGrid);
    timing.body.append(el('p', 'insp-note', `Ends at ${(clip.start + clip.duration) / 1000}s · ${clip.duration} ms long`));
    const split = actionButton('Split at playhead', 'razor', () => {
      report(doc.splitClip(clip.id, getTime()), 'Clip split');
    });
    split.classList.add('is-full');
    timing.body.append(split);

    const quick = el('div', 'btn-row btn-row--wrap');
    if (clip.type === 'video') {
      quick.append(actionButton('Freeze frame', 'safe', () => {
        report(doc.freezeFrame(clip.id, getTime()), 'Frame frozen');
      }));
      quick.append(actionButton(clip.reverse ? 'Play forward' : 'Reverse', 'transition', () => {
        report(doc.reverseClip(clip.id), 'Direction changed');
      }));
      quick.append(actionButton('Detach audio', 'wave', () => {
        report(doc.detachAudio(clip.id), 'Audio detached to its own clip');
      }));
    }
    if (clip.type !== 'audio') {
      quick.append(actionButton('Rotate 90°', 'reset', () => {
        const rotate = (((clip.transform?.rotate ?? 0) + 90) % 360);
        report(doc.updateClip(clip.id, { transform: { ...(clip.transform ?? {}), rotate } }), 'Rotated 90°');
      }));
      quick.append(actionButton('Mirror', 'copy', () => {
        const next = clip.flip === 'horizontal' || clip.flip === 'both' ? 'none' : 'horizontal';
        report(doc.updateClip(clip.id, { flip: next }), next === 'none' ? 'Mirror removed' : 'Mirrored');
      }));
    }
    if (quick.childElementCount) timing.body.append(quick);
    root.append(timing.wrap);

    if (clip.type !== 'audio') {
      const overlay = section('Overlay', clip.overlay ? 'picture in picture' : 'full frame');
      const preset = (patch, label) => {
        report(doc.updateClip(clip.id, { overlay: patch }), label);
      };
      const presets = el('div', 'btn-row btn-row--wrap');
      presets.append(
        actionButton('PIP', 'layers', () => preset({ x: 0.62, y: 0.61, width: 0.34, height: 0.34, radius: 16, borderColor: '#FFFFFF', borderWidth: 4, shadow: 0.45, shadowBlur: 30, opacity: 1 }, 'Picture-in-picture applied')),
        actionButton('Left split', 'layers', () => preset({ x: 0.04, y: 0.08, width: 0.44, height: 0.84, radius: 10, borderColor: '#FFFFFF', borderWidth: 0, shadow: 0.2, shadowBlur: 20, opacity: 1 }, 'Left split applied')),
        actionButton('Full frame', 'frame', () => report(doc.updateClip(clip.id, { overlay: undefined }), 'Overlay removed')),
      );
      overlay.body.append(presets);
      if (clip.overlay) {
        const o = clip.overlay;
        const overlayGrid = el('div', 'insp-grid');
        overlayGrid.append(
          field('X', numberInput(Math.round((o.x ?? 0) * 100), { min: 0, max: 100, step: 1, unit: '%' }, (x) => {
            report(doc.updateClip(clip.id, { overlay: { ...o, x: x / 100 } }), 'Overlay moved');
          })),
          field('Y', numberInput(Math.round((o.y ?? 0) * 100), { min: 0, max: 100, step: 1, unit: '%' }, (y) => {
            report(doc.updateClip(clip.id, { overlay: { ...o, y: y / 100 } }), 'Overlay moved');
          })),
          field('Width', numberInput(Math.round((o.width ?? 0.38) * 100), { min: 2, max: 100, step: 1, unit: '%' }, (width) => {
            report(doc.updateClip(clip.id, { overlay: { ...o, width: width / 100 } }), 'Overlay width changed');
          })),
          field('Height', numberInput(Math.round((o.height ?? 0.38) * 100), { min: 2, max: 100, step: 1, unit: '%' }, (height) => {
            report(doc.updateClip(clip.id, { overlay: { ...o, height: height / 100 } }), 'Overlay height changed');
          })),
        );
        overlay.body.append(overlayGrid);
        overlay.body.append(field('Border', colorInput(o.borderColor ?? '#FFFFFF', (borderColor) => {
          report(doc.updateClip(clip.id, { overlay: { ...o, borderColor, borderWidth: o.borderWidth || 4 } }), 'Overlay border colour changed');
        })));
        const borderGrid = el('div', 'insp-grid');
        borderGrid.append(
          field('Border width', numberInput(o.borderWidth ?? 0, { min: 0, max: 64, step: 1, unit: 'px' }, (borderWidth) => {
            report(doc.updateClip(clip.id, { overlay: { ...o, borderWidth } }), 'Overlay border changed');
          })),
          field('Corner', numberInput(o.radius ?? 0, { min: 0, max: 200, step: 1, unit: 'px' }, (radius) => {
            report(doc.updateClip(clip.id, { overlay: { ...o, radius } }), 'Overlay corners changed');
          })),
          field('Shadow', numberInput(Math.round((o.shadow ?? 0) * 100), { min: 0, max: 100, step: 1, unit: '%' }, (shadow) => {
            report(doc.updateClip(clip.id, { overlay: { ...o, shadow: shadow / 100 } }), 'Overlay shadow changed');
          })),
          field('Opacity', numberInput(Math.round((o.opacity ?? 1) * 100), { min: 0, max: 100, step: 1, unit: '%' }, (opacity) => {
            report(doc.updateClip(clip.id, { overlay: { ...o, opacity: opacity / 100 } }), 'Overlay opacity changed');
          })),
        );
        overlay.body.append(borderGrid);
      } else {
        overlay.body.append(el('p', 'insp-note', 'Pick a preset, drag the layer on the monitor to place it, or hold Shift while dragging to resize.'));
      }
      root.append(overlay.wrap);
    }

    if (clip.type === 'text') {
      const content = section('Text');
      content.body.append(field('Content', textInput(clip.text, (text) => {
        report(doc.updateClip(clip.id, { text }), 'Text updated');
      }, { multiline: true, maxLength: 500 })));

      const styleChips = el('div', 'preset-chips');
      for (const preset of STYLE_PRESETS) {
        const chip = el('button', 'preset-chip');
        chip.type = 'button';
        chip.title = `${preset.name} type treatment`;
        const active = clip.style.font === preset.style.font
          && clip.style.weight === preset.style.weight
          && clip.style.color.toUpperCase() === preset.style.color;
        if (active) chip.classList.add('is-active');
        const sample = el('span', 'preset-chip__sample', 'Aa');
        sample.style.fontFamily = PRESET_FONTS[preset.style.font];
        sample.style.fontWeight = String(preset.style.weight);
        sample.style.color = preset.style.color;
        chip.append(sample, el('span', 'preset-chip__name', preset.name));
        chip.addEventListener('click', () => {
          report(
            doc.updateClip(clip.id, { style: { ...clip.style, ...preset.style } }),
            `${preset.name} style applied`,
          );
        });
        styleChips.append(chip);
      }
      content.body.append(field('Style', styleChips, 'Type treatments change font, weight, colour and leading.'));

      content.body.append(field('Font', selectInput(clip.style.font, FONT_VALUES.map((font) => ({
        value: font,
        label: { sans: 'Sans', serif: 'Serif', mono: 'Mono', condensed: 'Condensed' }[font] ?? font,
      })), (font) => {
        report(doc.updateClip(clip.id, { style: { ...clip.style, font } }), 'Font changed');
      })));
      const styleGrid = el('div', 'insp-grid');
      styleGrid.append(
        field('Size', numberInput(clip.style.size, { min: 0.02, max: 0.35, step: 0.005, unit: '×h' }, (size) => {
          report(doc.updateClip(clip.id, { style: { ...clip.style, size } }), 'Text size changed');
        })),
        field('Weight', selectInput(clip.style.weight, WEIGHT_VALUES.map((weight) => ({
          value: weight,
          label: String(weight),
        })), (weight) => {
          report(doc.updateClip(clip.id, { style: { ...clip.style, weight: Number(weight) } }), 'Weight changed');
        })),
      );
      content.body.append(styleGrid);
      content.body.append(field('Colour', colorInput(clip.style.color, (color) => {
        report(doc.updateClip(clip.id, { style: { ...clip.style, color } }), 'Text colour changed');
      })));
      content.body.append(field('Align', segment([
        { value: 'left', label: 'Left' },
        { value: 'center', label: 'Center' },
        { value: 'right', label: 'Right' },
      ], clip.style.align, (align) => {
        report(doc.updateClip(clip.id, { style: { ...clip.style, align } }), 'Alignment changed');
      })));
      content.body.append(field('Line height', numberInput(clip.style.lineHeight ?? 1.15, {
        min: 0.8, max: 2.5, step: 0.01,
      }, (lineHeight) => {
        report(doc.updateClip(clip.id, { style: { ...clip.style, lineHeight } }), 'Line height changed');
      })));
      root.append(content.wrap);

      const outline = section('Text treatment', 'outline, shadow, plate');
      const stroke = clip.style.stroke ?? { color: '#05070C', width: 0 };
      const shadow = clip.style.shadow ?? { color: '#000000', blur: 12, x: 0, y: 6 };
      const plate = clip.style.plate ?? { color: '#05070C', opacity: 0.62, padding: 0.06, radius: 18 };
      const patchStyle = (key, value, message) => {
        report(doc.updateClip(clip.id, { style: { ...clip.style, [key]: value } }), message);
      };
      outline.body.append(field('Outline colour', colorInput(stroke.color, (color) => {
        patchStyle('stroke', { ...stroke, color, width: stroke.width || 0.055 }, 'Text outline colour changed');
      })));
      outline.body.append(rangeField('Outline width', stroke.width ?? 0, {
        min: 0, max: 0.2, step: 0.005, format: (v) => `${Math.round(v * 100)}%`,
      }, (width) => patchStyle('stroke', { ...stroke, width }, 'Text outline width changed')));
      outline.body.append(field('Shadow colour', colorInput(shadow.color, (color) => {
        patchStyle('shadow', { ...shadow, color }, 'Text shadow colour changed');
      })));
      const shadowGrid = el('div', 'insp-grid');
      shadowGrid.append(
        field('Shadow blur', numberInput(shadow.blur ?? 0, { min: 0, max: 60, step: 1, unit: 'px' }, (blur) => {
          patchStyle('shadow', { ...shadow, blur }, 'Text shadow blur changed');
        })),
        field('Shadow Y', numberInput(shadow.y ?? 0, { min: -60, max: 60, step: 1, unit: 'px' }, (y) => {
          patchStyle('shadow', { ...shadow, y }, 'Text shadow moved');
        })),
      );
      outline.body.append(shadowGrid);
      outline.body.append(field('Plate colour', colorInput(plate.color, (color) => {
        patchStyle('plate', { ...plate, color }, 'Text plate colour changed');
      })));
      const plateGrid = el('div', 'insp-grid');
      plateGrid.append(
        field('Plate opacity', numberInput(Math.round((plate.opacity ?? 0.62) * 100), { min: 0, max: 100, step: 1, unit: '%' }, (opacity) => {
          patchStyle('plate', { ...plate, opacity: opacity / 100 }, 'Text plate opacity changed');
        })),
        field('Plate padding', numberInput(Math.round((plate.padding ?? 0.06) * 100), { min: 0, max: 50, step: 1, unit: '%' }, (padding) => {
          patchStyle('plate', { ...plate, padding: padding / 100 }, 'Text plate padding changed');
        })),
      );
      outline.body.append(plateGrid);
      root.append(outline.wrap);

      const box = section('Text box');
      const boxGrid = el('div', 'insp-grid');
      boxGrid.append(
        field('X', numberInput(Math.round(clip.box.x * 100), { min: 0, max: 100, step: 1, unit: '%' }, (value) => {
          report(doc.updateClip(clip.id, { box: { ...clip.box, x: value / 100 } }), 'Box moved');
        })),
        field('Y', numberInput(Math.round(clip.box.y * 100), { min: 0, max: 100, step: 1, unit: '%' }, (value) => {
          report(doc.updateClip(clip.id, { box: { ...clip.box, y: value / 100 } }), 'Box moved');
        })),
      );
      boxGrid.append(field('Width', numberInput(Math.round(clip.box.width * 100), {
        min: 5, max: 100, step: 1, unit: '%',
      }, (value) => {
        report(doc.updateClip(clip.id, { box: { ...clip.box, width: value / 100 } }), 'Box width changed');
      })));
      boxGrid.append(field('Vertical', selectInput(clip.box.valign, [
        { value: 'top', label: 'Top' },
        { value: 'middle', label: 'Middle' },
        { value: 'bottom', label: 'Bottom' },
      ], (valign) => {
        report(doc.updateClip(clip.id, { box: { ...clip.box, valign } }), 'Vertical anchor changed');
      })));
      box.body.append(boxGrid);
      root.append(box.wrap);
    }

    if (clip.type === 'video' || clip.type === 'image') {
      const media = section('Source');
      const item = (project.media ?? []).find((entry) => entry.id === clip.media);
      media.body.append(field('Media', el('span', 'insp-value', item?.name ?? clip.media ?? '—')));
      media.body.append(field('Fit', selectInput(clip.fit ?? 'cover', [
        { value: 'cover', label: 'Cover' },
        { value: 'contain', label: 'Contain' },
        { value: 'stretch', label: 'Stretch' },
      ], (fit) => {
        report(doc.updateClip(clip.id, { fit }), 'Fit changed');
      })));
      root.append(media.wrap);
    }

    if (clip.type === 'text') {
      const animate = section('Animate in', clip.animateIn ? 'text animation' : 'none');
      animate.body.append(field('Preset', selectInput(clip.animateIn?.asset ?? '', [
        { value: '', label: 'None' },
        ...animations.map((asset) => ({ value: asset.id, label: asset.name })),
      ], (assetId) => {
        report(doc.setAnimation(clip.id, 'animateIn', assetId || null, clip.animateIn?.duration), assetId ? 'Entrance applied' : 'Entrance removed');
      })));
      if (clip.animateIn) {
        animate.body.append(field('Duration', numberInput(clip.animateIn.duration, {
          min: 50, max: Math.min(3000, clip.duration), step: 10, unit: 'ms',
        }, (duration) => {
          report(doc.updateClip(clip.id, { animateIn: { ...clip.animateIn, duration } }), 'Entrance duration changed');
        })));
        animate.body.append(...paramFields(clip.animateIn.asset, clip.animateIn.params ?? {}, (params) => {
          report(doc.updateClip(clip.id, { animateIn: { ...clip.animateIn, params } }), 'Entrance parameter changed');
        }));
      }
      root.append(animate.wrap);
    }

    if (clip.type !== 'audio') {
      const transition = section('Transition in', clip.transitionIn ? 'transition' : 'none');
      transition.body.append(field('Preset', selectInput(clip.transitionIn?.asset ?? '', [
        { value: '', label: 'None' },
        ...transitions.map((asset) => ({ value: asset.id, label: asset.name })),
      ], (assetId) => {
        report(doc.setAnimation(clip.id, 'transitionIn', assetId || null, clip.transitionIn?.duration), assetId ? 'Transition applied' : 'Transition removed');
      }), 'The clip overlaps the previous one by the transition length.'));
      if (clip.transitionIn) {
        transition.body.append(field('Duration', numberInput(clip.transitionIn.duration, {
          min: 100, max: Math.min(2000, clip.duration), step: 10, unit: 'ms',
        }, (duration) => {
          report(doc.updateClip(clip.id, { transitionIn: { ...clip.transitionIn, duration } }), 'Transition duration changed');
        })));
        transition.body.append(...paramFields(clip.transitionIn.asset, clip.transitionIn.params ?? {}, (params) => {
          report(doc.updateClip(clip.id, { transitionIn: { ...clip.transitionIn, params } }), 'Transition parameter changed');
        }));
      }
      root.append(transition.wrap);
    }

    if (clip.type === 'audio' && clip.sound) {
      const audio = section('Sound', library.byId.get(clip.sound.asset)?.name ?? 'SFX');
      const audioGrid = el('div', 'insp-grid');
      audioGrid.append(
        field('Volume', numberInput(clip.volume ?? 1, { min: 0, max: 2, step: 0.05 }, (volume) => {
          report(doc.updateClip(clip.id, { volume }), 'Volume changed');
        })),
        field('Fade in', numberInput(clip.fadeIn ?? 0, { min: 0, max: 10000, step: 50, unit: 'ms' }, (fadeIn) => {
          report(doc.updateClip(clip.id, { fadeIn }), 'Fade in changed');
        })),
      );
      audioGrid.append(field('Fade out', numberInput(clip.fadeOut ?? 0, {
        min: 0, max: 10000, step: 50, unit: 'ms',
      }, (fadeOut) => {
        report(doc.updateClip(clip.id, { fadeOut }), 'Fade out changed');
      })));
      audio.body.append(audioGrid);
      audio.body.append(...paramFields(clip.sound.asset, clip.sound.params ?? {}, (params) => {
        report(doc.updateClip(clip.id, { sound: { ...clip.sound, params } }), 'Sound parameter changed');
      }));
      appendAudioProcessing(audio.body);
      root.append(audio.wrap);
    }

    if (clip.type !== 'audio') {
      const transform = section('Transform');
      transform.body.append(field('Opacity', numberInput(clip.opacity ?? 1, {
        min: 0, max: 1, step: 0.05,
      }, (opacity) => {
        report(doc.updateClip(clip.id, { opacity }), 'Opacity changed');
      })));
      const transformGrid = el('div', 'insp-grid');
      transformGrid.append(field('Scale', numberInput(clip.transform?.scale ?? 1, {
        min: 0.05, max: 8, step: 0.01,
      }, (scale) => {
        report(doc.updateClip(clip.id, { transform: { ...(clip.transform ?? {}), scale } }), 'Scale changed');
      })));
      transformGrid.append(field('Rotate', numberInput(clip.transform?.rotate ?? 0, {
        min: -360, max: 360, step: 1, unit: '°',
      }, (rotate) => {
        report(doc.updateClip(clip.id, { transform: { ...(clip.transform ?? {}), rotate } }), 'Rotation changed');
      })));
      transform.body.append(transformGrid);

      transform.body.append(field('Blend', selectInput(clip.blend ?? 'normal', BLEND_OPTIONS.map(([value, label]) => ({
        value,
        label,
      })), (blend) => {
        report(doc.updateClip(clip.id, { blend: blend === 'normal' ? undefined : blend }), blend === 'normal' ? 'Normal blending' : `Blend: ${blend}`);
      }), 'Blends this clip with the tracks underneath it.'));
      root.append(transform.wrap);
    }

    if (clip.type !== 'audio') {
      renderMotion();
      renderMotionGraphics();
      renderCrop();
      renderColour();
      renderEffects();
      renderMask();
      renderKey();
      renderKeyframes();
      renderCurves();
      renderWheels();
      renderHsl();
      renderScopes();
    }
    if (clip.type === 'audio' && !clip.sound) renderAudio();
  }

  /* ---------------------------------------------------------------- effects */

  function hasKey(prop) {
    return Boolean(clip.keyframes?.[prop]?.length);
  }

  function patchFor(prop, value) {
    if (prop === 'speed') return { speed: value };
    if (['x', 'y', 'scale', 'rotate'].includes(prop)) {
      return { transform: { ...(clip.transform ?? {}), [prop]: value } };
    }
    return { [prop]: value };
  }

  /** Editing a property that is already keyed writes a keyframe at the playhead. */
  function writeValue(prop, value, message) {
    if (hasKey(prop)) {
      report(doc.setKeyframe(clip.id, prop, value, getTime()), `${message} · keyframe`);
      return;
    }
    report(doc.updateClip(clip.id, patchFor(prop, value)), message);
  }

  function currentValue(prop) {
    const local = Math.min(Math.max(getTime() - clip.start, 0), clip.duration);
    const props = sampleClipProps(clip, local);
    if (prop === 'speed') return clip.speed ?? 1;
    return props[prop] ?? 0;
  }

  function renderMotion() {
    if (clip.type !== 'video') return;
    const motion = section('Speed & motion', clip.freeze ? 'frozen' : clip.reverse ? 'reverse' : 'video');
    const grid = el('div', 'insp-grid');
    grid.append(field('Speed', numberInput(clip.speed ?? 1, {
      min: 0.25, max: 4, step: 0.05, unit: '×',
    }, (speed) => writeValue('speed', speed, `Speed ${speed}×`))));
    grid.append(field('Frame', selectInput(clip.freeze ? 'freeze' : clip.reverse ? 'reverse' : 'normal', [
      { value: 'normal', label: 'Normal' },
      { value: 'reverse', label: 'Reversed' },
      { value: 'freeze', label: 'Frozen' },
    ], (value) => {
      if (value === 'normal') report(doc.updateClip(clip.id, { reverse: undefined, freeze: undefined }), 'Normal playback');
      else if (value === 'freeze') report(doc.updateClip(clip.id, { freeze: true }), 'Frame frozen');
      else report(doc.updateClip(clip.id, { reverse: true, freeze: undefined }), 'Clip reversed');
    })));
    motion.body.append(grid);

    const chips = el('div', 'preset-chips');
    for (const preset of SPEED_RAMPS) {
      const chip = el('button', 'preset-chip preset-chip--text');
      chip.type = 'button';
      chip.append(el('span', 'preset-chip__name', preset.name));
      chip.addEventListener('click', () => {
        const seen = new Set();
        const list = preset.list
          .map((keyframe) => ({ t: Math.min(keyframe.t, clip.duration), v: keyframe.v, ease: 'easeInOut' }))
          .filter((keyframe) => {
            if (seen.has(keyframe.t)) return false;
            seen.add(keyframe.t);
            return true;
          });
        report(doc.updateClip(clip.id, {
          keyframes: { ...(clip.keyframes ?? {}), speed: list },
        }), `Speed ramp: ${preset.name}`);
      });
      chips.append(chip);
    }
    motion.body.append(field('Ramps', chips, 'A speed ramp keyframes the playback rate across the clip.'));

    if (clip.keyframes?.speed) {
      motion.body.append(el('p', 'insp-note', `${clip.keyframes.speed.length} speed keyframes · ${clip.keyframes.speed.map((k) => `${(k.t / 1000).toFixed(1)}s→${k.v}×`).join(' · ')}`));
      motion.body.append(actionButton('Clear speed ramp', 'trash', () => {
        report(doc.clearKeyframes(clip.id, 'speed'), 'Speed ramp cleared');
      }));
    }
    root.append(motion.wrap);
  }

  function renderCrop() {
    const crop = clip.crop;
    const wrap = section('Crop, flip & rotate', crop ? 'cropped' : 'full frame');
    if (!crop) {
      wrap.body.append(actionButton('Start cropping', 'fit', () => {
        report(doc.updateClip(clip.id, { crop: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } }), 'Crop added');
      }, 'accent'));
    } else {
      const grid = el('div', 'insp-grid insp-grid--4');
      for (const key of ['x', 'y', 'w', 'h']) {
        grid.append(field(key.toUpperCase(), numberInput(Math.round(crop[key] * 100), {
          min: 0, max: 100, step: 1, unit: '%',
        }, (value) => {
          const next = { ...crop, [key]: value / 100 };
          const message = doc.updateClip(clip.id, { crop: next });
          report(message, 'Crop changed');
        })));
      }
      wrap.body.append(grid);
      wrap.body.append(actionButton('Reset crop', 'reset', () => {
        report(doc.updateClip(clip.id, { crop: undefined }), 'Crop reset');
      }));
    }

    wrap.body.append(field('Flip', segment([
      { value: 'none', label: 'None' },
      { value: 'horizontal', label: 'H' },
      { value: 'vertical', label: 'V' },
      { value: 'both', label: 'Both' },
    ], clip.flip ?? 'none', (flip) => {
      report(doc.updateClip(clip.id, { flip: flip === 'none' ? undefined : flip }), 'Flip changed');
    })));
    const rotation = clip.transform?.rotate ?? 0;
    wrap.body.append(field('Rotation', numberInput(rotation, { min: -360, max: 360, step: 1, unit: '°' }, (rotate) => writeValue('rotate', rotate, 'Rotation changed'))));
    root.append(wrap.wrap);
  }

  const GRADE_GROUPS = [
    ['Light', [
      ['exposure', 'Exposure', -2, 2, 0.01, (v) => formatSigned(v)],
      ['brightness', 'Brightness', -1, 1, 0.01, (v) => formatSigned(v)],
      ['contrast', 'Contrast', -1, 1, 0.01, (v) => formatSigned(v)],
      ['highlights', 'Highlights', -1, 1, 0.01, (v) => formatSigned(v)],
      ['shadows', 'Shadows', -1, 1, 0.01, (v) => formatSigned(v)],
      ['whites', 'Whites', -1, 1, 0.01, (v) => formatSigned(v)],
      ['blacks', 'Blacks', -1, 1, 0.01, (v) => formatSigned(v)],
    ]],
    ['Colour', [
      ['saturation', 'Saturation', -1, 1, 0.01, (v) => formatSigned(v)],
      ['vibrance', 'Vibrance', -1, 1, 0.01, (v) => formatSigned(v)],
      ['temperature', 'Temperature', -1, 1, 0.01, (v) => formatSigned(v)],
      ['tint', 'Tint', -1, 1, 0.01, (v) => formatSigned(v)],
      ['hue', 'Hue', -180, 180, 1, (v) => `${Math.round(v)}°`],
    ]],
    ['Detail', [
      ['clarity', 'Clarity', 0, 2, 0.01, (v) => formatPercent(v / 2)],
      ['blur', 'Blur', 0, 40, 0.5, (v) => `${Math.round(v)} px`],
    ]],
    ['Finish', [
      ['vignette', 'Vignette', 0, 1, 0.01, formatPercent],
      ['grain', 'Grain', 0, 1, 0.01, formatPercent],
      ['fade', 'Fade', 0, 1, 0.01, formatPercent],
    ]],
  ];

  function patchGrade(key, value, message) {
    report(doc.updateClip(clip.id, { grade: { ...(clip.grade ?? {}), [key]: value } }), message);
  }

  function renderColour() {
    const grade = clip.grade ?? {};
    const hasAny = Boolean(clip.grade || clip.curves || clip.wheels || clip.hsl || clip.effects?.length);
    const active = activeLook(clip) ?? (hasAny ? null : LOOKS[0]);
    const wrap = section('Colour & filters', active ? active.name : clip.grade ? 'custom' : 'none');

    const chips = el('div', 'look-grid');
    for (const look of LOOKS) {
      const chip = el('button', `look-chip${active?.id === look.id ? ' is-active' : ''}`);
      chip.type = 'button';
      chip.title = look.id === 'original'
        ? 'Remove the look, curves, wheels and HSL bands from this clip'
        : `${look.name} · ${look.group}`;
      const swatch = el('span', 'look-chip__swatch');
      swatch.style.background = look.id === 'original'
        ? 'linear-gradient(135deg, #26303d, #5c6b7d)'
        : lookSwatch(look);
      chip.append(swatch, el('span', 'look-chip__name', look.name));
      chip.addEventListener('click', () => {
        const patch = look.id === 'original'
          ? { grade: undefined, curves: undefined, wheels: undefined, hsl: undefined, effects: undefined }
          : lookPatch(look.id);
        report(doc.updateClip(clip.id, patch), look.id === 'original' ? 'Colour reset' : `${look.name} look applied`);
      });
      chips.append(chip);
    }
    wrap.body.append(field('Looks', chips, 'A look writes real grade values, curves, wheels and — where it needs them — effects. Nothing is hidden.'));

    for (const [groupName, settings] of GRADE_GROUPS) {
      const block = el('div', 'grade-block');
      const head = el('div', 'grade-block__head');
      head.append(el('span', 'eyebrow', groupName));
      block.append(head);
      const grid = el('div', 'insp-grid insp-grid--2');
      for (const [key, label, min, max, step, format] of settings) {
        grid.append(rangeField(label, grade[key] ?? 0, { min, max, step, format }, (value) => {
          patchGrade(key, value, `${label} ${format(value)}`);
        }));
      }
      block.append(grid);
      wrap.body.append(block);
    }

    wrap.body.append(el('p', 'insp-note', 'The whole grade is baked into a 33³ LUT and applied on the GPU, so the preview and the export use exactly the same maths.'));
    wrap.body.append(actionButton('Reset colour', 'reset', () => {
      report(doc.updateClip(clip.id, {
        grade: undefined, curves: undefined, wheels: undefined, hsl: undefined,
      }), 'Colour reset');
    }));
    root.append(wrap.wrap);
  }

  function renderCurves() {
    const curves = clip.curves ?? {};
    const wrap = section('Tone curves', curves[curveChannel] ? `${curveChannel.toUpperCase()} curve` : 'flat');
    const tabs = el('div', 'curve-tabs');
    for (const channel of CURVE_CHANNELS) {
      const button = el('button', 'seg__btn', channel === 'master' ? 'RGB' : channel.toUpperCase());
      button.type = 'button';
      if (channel === curveChannel) button.classList.add('is-active');
      if (curves[channel]) button.classList.add('has-curve');
      button.addEventListener('click', () => {
        curveChannel = channel;
        renderInspectorNow();
      });
      tabs.append(button);
    }
    wrap.body.append(field('Channel', tabs));

    const points = curves[curveChannel] ?? [[0, 0], [1, 1]];
    wrap.body.append(curveEditor(points, (next) => {
      report(doc.updateClip(clip.id, { curves: { ...curves, [curveChannel]: next } }), `${curveChannel.toUpperCase()} curve updated`);
    }));
    wrap.body.append(el('p', 'insp-note', 'Drag a point to bend the curve, click the graph to add one, double-click a point to remove it.'));

    const row = el('div', 'btn-row');
    row.append(actionButton('Reset channel', 'reset', () => {
      const next = { ...curves };
      delete next[curveChannel];
      report(doc.updateClip(clip.id, { curves: Object.keys(next).length ? next : undefined }), `${curveChannel.toUpperCase()} curve reset`);
    }));
    row.append(actionButton('Reset all', 'trash', () => {
      report(doc.updateClip(clip.id, { curves: undefined }), 'Curves reset');
    }));
    wrap.body.append(row);
    root.append(wrap.wrap);
  }

  function renderWheels() {
    const wheels = clip.wheels ?? {};
    const wrap = section('Colour wheels', clip.wheels ? 'lift · gamma · gain' : 'neutral');
    const grid = el('div', 'wheel-grid');
    for (const band of WHEEL_BANDS) {
      grid.append(wheelPad(WHEEL_LABELS[band], wheels[band], (next) => {
        report(doc.updateClip(clip.id, { wheels: { ...wheels, [band]: next } }), `${WHEEL_LABELS[band]} wheel set`);
      }));
    }
    wrap.body.append(grid);
    wrap.body.append(el('p', 'insp-note', 'Push the puck towards a hue to tint that tonal range. Luma lifts or lowers the range without changing its hue.'));
    root.append(wrap.wrap);
  }

  function renderHsl() {
    const hsl = clip.hsl ?? {};
    const band = hsl[hslBand] ?? { h: 0, s: 0, l: 0 };
    const wrap = section('HSL bands', clip.hsl ? `${Object.keys(hsl).length} band${Object.keys(hsl).length === 1 ? '' : 's'}` : 'neutral');
    wrap.body.append(field('Band', selectInput(hslBand, HSL_BAND_KEYS.map((key) => ({
      value: key,
      label: BAND_LABELS[key],
    })), (next) => {
      hslBand = next;
      renderInspectorNow();
    })));

    const patchBand = (key, value, message) => {
      report(doc.updateClip(clip.id, {
        hsl: { ...hsl, [hslBand]: { h: 0, s: 0, l: 0, ...band, [key]: value } },
      }), message);
    };
    wrap.body.append(rangeField('Hue shift', band.h ?? 0, {
      min: -60, max: 60, step: 1, format: (v) => `${Math.round(v)}°`,
    }, (v) => patchBand('h', v, `${BAND_LABELS[hslBand]} hue shifted`)));
    wrap.body.append(rangeField('Saturation', band.s ?? 0, {
      min: -1, max: 1, step: 0.01, format: (v) => formatSigned(v),
    }, (v) => patchBand('s', v, `${BAND_LABELS[hslBand]} saturation`)));
    wrap.body.append(rangeField('Lightness', band.l ?? 0, {
      min: -1, max: 1, step: 0.01, format: (v) => formatSigned(v),
    }, (v) => patchBand('l', v, `${BAND_LABELS[hslBand]} lightness`)));

    const row = el('div', 'btn-row');
    row.append(actionButton('Reset band', 'reset', () => {
      const next = { ...hsl };
      delete next[hslBand];
      report(doc.updateClip(clip.id, { hsl: Object.keys(next).length ? next : undefined }), `${BAND_LABELS[hslBand]} band reset`);
    }));
    row.append(actionButton('Reset all', 'trash', () => {
      report(doc.updateClip(clip.id, { hsl: undefined }), 'HSL bands reset');
    }));
    wrap.body.append(row);
    root.append(wrap.wrap);
  }

  function renderScopes() {
    const wrap = section('Scopes', 'histogram · vectorscope');
    const row = el('div', 'scopes');
    const histCanvas = el('canvas', 'scope');
    histCanvas.width = 256;
    histCanvas.height = 96;
    histCanvas.setAttribute('aria-label', 'RGB histogram');
    const vecCanvas = el('canvas', 'scope scope--square');
    vecCanvas.width = 96;
    vecCanvas.height = 96;
    vecCanvas.setAttribute('aria-label', 'Vectorscope');
    row.append(histCanvas, vecCanvas);
    const note = el('p', 'insp-note', '');
    const draw = () => {
      const frame = getFrame?.();
      if (!frame) {
        note.textContent = 'The program monitor is not ready yet.';
        return;
      }
      drawScopes(histCanvas, vecCanvas, frame);
      note.textContent = `Sampled the program monitor at ${(getTime() / 1000).toFixed(2)}s — after the look.`;
    };
    draw();
    wrap.body.append(row, note);
    wrap.body.append(actionButton('Refresh scopes', 'reset', draw));
    root.append(wrap.wrap);
  }

  function renderEffects() {
    const effects = clip.effects ?? [];
    const wrap = section('Effects', effects.length ? `${effects.length} / ${MAX_EFFECTS}` : 'none');

    const addRow = el('div', 'fx-add');
    const select = el('select', 'inp inp--select');
    select.setAttribute('aria-label', 'Effect to add');
    for (const groupName of EFFECT_GROUPS) {
      const group = document.createElement('optgroup');
      group.label = groupName;
      for (const spec of EFFECTS.filter((effect) => effect.group === groupName)) {
        const option = el('option', null, spec.name);
        option.value = spec.id;
        group.append(option);
      }
      select.append(group);
    }
    addRow.append(select, actionButton('Add', 'plus', () => {
      if (effects.length >= MAX_EFFECTS) {
        onStatus?.({ tone: 'warn', message: `The stack holds ${MAX_EFFECTS} effects` });
        return;
      }
      const type = select.value;
      const effect = { type, ...(effectDefaults(type) ?? {}) };
      report(doc.updateClip(clip.id, { effects: [...effects, effect] }), `${EFFECT_BY_ID.get(type)?.name ?? type} added`);
    }, 'accent'));
    wrap.body.append(addRow);

    if (!effects.length) {
      wrap.body.append(el('p', 'insp-note', 'Effects run in order before the grade — blur, distort, stylise, then colour. Stack up to eight.'));
    }

    const patchEffect = (index, patch, message) => {
      const next = effects.map((effect, i) => (i === index ? { ...effect, ...patch } : effect));
      report(doc.updateClip(clip.id, { effects: next }), message);
    };

    effects.forEach((effect, index) => {
      const spec = EFFECT_BY_ID.get(effect.type);
      if (!spec) return;
      const card = el('div', 'fx-card');
      const head = el('div', 'fx-card__head');
      const badge = el('span', 'fx-card__index', String(index + 1));
      const tools = el('div', 'fx-card__tools');
      const move = (delta) => {
        const target = index + delta;
        if (target < 0 || target >= effects.length) return;
        const next = [...effects];
        const [item] = next.splice(index, 1);
        next.splice(target, 0, item);
        report(doc.updateClip(clip.id, { effects: next }), `${spec.name} moved ${delta < 0 ? 'up' : 'down'}`);
      };
      const up = el('button', 'icon-btn icon-btn--tiny', '↑');
      up.type = 'button';
      up.title = 'Move effect earlier';
      up.addEventListener('click', () => move(-1));
      const down = el('button', 'icon-btn icon-btn--tiny', '↓');
      down.type = 'button';
      down.title = 'Move effect later';
      down.addEventListener('click', () => move(1));
      const remove = el('button', 'icon-btn icon-btn--tiny icon-btn--danger');
      remove.type = 'button';
      remove.innerHTML = icon('trash', 11);
      remove.title = 'Remove effect';
      remove.addEventListener('click', () => {
        report(doc.updateClip(clip.id, { effects: effects.filter((_, i) => i !== index) }), `${spec.name} removed`);
      });
      tools.append(up, down, remove);
      head.append(badge, el('strong', 'fx-card__name', spec.name), tools);

      const body = el('div', 'fx-card__body');
      for (const param of spec.params) {
        const value = effect[param.key] ?? param.default;
        if (param.type === 'color') {
          body.append(field(param.label, colorInput(value, (hex) => patchEffect(index, { [param.key]: hex }, `${spec.name} ${param.label.toLowerCase()}`))));
        } else if (param.type === 'enum') {
          body.append(field(param.label, selectInput(value, param.options.map(([id, label]) => ({
            value: id, label,
          })), (next) => patchEffect(index, { [param.key]: next }, `${spec.name} ${param.label.toLowerCase()}`))));
        } else {
          const percent = param.max <= 2 && param.min >= 0;
          body.append(rangeField(param.label, value, {
            min: param.min,
            max: param.max,
            step: param.step,
            format: percent ? formatPercent : (v) => String(Math.round(v * 100) / 100),
          }, (next) => patchEffect(index, { [param.key]: next }, `${spec.name} ${param.label.toLowerCase()}`)));
        }
      }
      body.append(rangeField('Mix', effect.mix ?? 1, {
        min: 0, max: 1, step: 0.01, format: formatPercent,
      }, (next) => patchEffect(index, { mix: next }, `${spec.name} mix`)));
      card.append(head, body);
      wrap.body.append(card);
    });

    if (effects.length) {
      wrap.body.append(actionButton('Clear effects', 'trash', () => {
        report(doc.updateClip(clip.id, { effects: undefined }), 'Effects cleared');
      }));
    }
    root.append(wrap.wrap);
  }

  function renderMotionGraphics() {
    const wrap = section('Motion graphics', clip.keyframes ? 'keyframed' : 'presets');
    const grid = el('div', 'motion-grid');
    for (const preset of MOTION_PRESETS) {
      const button = el('button', 'motion-chip');
      button.type = 'button';
      button.title = preset.hint;
      button.append(el('span', 'motion-chip__name', preset.name));
      button.addEventListener('click', () => {
        const next = applyMotion(preset.id, clip.keyframes, clip.duration);
        if (!next) return;
        report(doc.updateClip(clip.id, { keyframes: next }), `Motion: ${preset.name}`);
      });
      grid.append(button);
    }
    wrap.body.append(grid);
    wrap.body.append(el('p', 'insp-note', 'Every preset writes ordinary keyframes, so the result stays editable on the timeline.'));
    if (clip.keyframes) {
      wrap.body.append(actionButton('Clear all animation', 'trash', () => {
        report(doc.updateClip(clip.id, { keyframes: undefined }), 'All keyframes cleared');
      }));
    }
    root.append(wrap.wrap);
  }

  function renderMask() {
    const mask = clip.mask;
    const wrap = section('Mask', mask ? mask.shape : 'none');
    const chips = el('div', 'preset-chips');
    for (const preset of MASK_PRESETS) {
      const chip = el('button', 'preset-chip preset-chip--text');
      chip.type = 'button';
      chip.append(el('span', 'preset-chip__name', preset.name));
      chip.title = `${preset.name} mask`;
      chip.addEventListener('click', () => {
        report(doc.updateClip(clip.id, { mask: { ...preset.mask } }), `${preset.name} mask applied`);
      });
      chips.append(chip);
    }
    wrap.body.append(field('Shapes', chips, 'Masks cut the clip to a shape; invert them for a reveal or a split screen.'));

    if (mask) {
      wrap.body.append(field('Shape', selectInput(mask.shape, [
        { value: 'rect', label: 'Rectangle' },
        { value: 'ellipse', label: 'Ellipse' },
        { value: 'triangle', label: 'Triangle' },
        { value: 'polygon', label: 'Polygon (custom)' },
      ], (shape) => {
        const next = { ...mask, shape };
        if (shape === 'polygon' && !next.points) next.points = [[0.08, 0.08], [0.92, 0.22], [0.7, 0.94], [0.12, 0.78]];
        report(doc.updateClip(clip.id, { mask: next }), 'Mask shape changed');
      })));

      if (mask.shape !== 'polygon') {
        const grid = el('div', 'insp-grid insp-grid--4');
        for (const key of ['x', 'y', 'w', 'h']) {
          grid.append(field(key.toUpperCase(), numberInput(Math.round((mask[key] ?? 0) * 100), {
            min: -50, max: 150, step: 1, unit: '%',
          }, (value) => {
            report(doc.updateClip(clip.id, { mask: { ...mask, [key]: value / 100 } }), 'Mask moved');
          })));
        }
        wrap.body.append(grid);
        wrap.body.append(field('Rotate', numberInput(mask.rotate ?? 0, { min: -180, max: 180, step: 1, unit: '°' }, (rotate) => {
          report(doc.updateClip(clip.id, { mask: { ...mask, rotate } }), 'Mask rotated');
        })));
      } else {
        wrap.body.append(el('p', 'insp-note', `${mask.points?.length ?? 0} points · edit them in the project JSON, or pick another shape.`));
      }
      wrap.body.append(field('Feather', numberInput(mask.feather ?? 0, { min: 0, max: 0.5, step: 0.01 }, (feather) => {
        report(doc.updateClip(clip.id, { mask: { ...mask, feather } }), 'Feather changed');
      })));
      const invert = el('label', 'check');
      const invertInput = el('input');
      invertInput.type = 'checkbox';
      invertInput.checked = Boolean(mask.invert);
      invertInput.addEventListener('change', () => {
        report(doc.updateClip(clip.id, { mask: { ...mask, invert: invertInput.checked } }), 'Invert toggled');
      });
      invert.append(invertInput, el('span', null, 'Invert mask'));
      wrap.body.append(invert);
      wrap.body.append(actionButton('Remove mask', 'trash', () => {
        report(doc.updateClip(clip.id, { mask: undefined }), 'Mask removed');
      }));
    }
    root.append(wrap.wrap);
  }

  function renderKey() {
    const wrap = section('Background removal', clip.key ? 'chroma key' : 'none');
    if (!clip.key) {
      const swatch = colorInput('#00FF00', (color) => {
        report(doc.updateClip(clip.id, { key: { color, tolerance: 0.3, softness: 0.16, spill: 0.4 } }), 'Chroma key enabled');
      });
      wrap.body.append(field('Key colour', swatch, 'Pick the screen colour, then use the sliders.'));
      wrap.body.append(actionButton('Key green screen', 'eye', () => {
        report(doc.updateClip(clip.id, { key: { color: '#00FF00', tolerance: 0.3, softness: 0.16, spill: 0.4 } }), 'Chroma key enabled');
      }, 'accent'));
    } else {
      wrap.body.append(field('Key colour', colorInput(clip.key.color, (color) => {
        report(doc.updateClip(clip.id, { key: { ...clip.key, color } }), 'Key colour changed');
      })));
      const grid = el('div', 'insp-grid');
      for (const [key, label] of [['tolerance', 'Tolerance'], ['softness', 'Softness'], ['spill', 'Spill']]) {
        grid.append(field(label, numberInput(clip.key[key] ?? 0, { min: 0, max: 1, step: 0.01 }, (value) => {
          report(doc.updateClip(clip.id, { key: { ...clip.key, [key]: value } }), `${label} ${value}`);
        })));
      }
      wrap.body.append(grid);
      wrap.body.append(actionButton('Remove key', 'trash', () => {
        report(doc.updateClip(clip.id, { key: undefined }), 'Chroma key removed');
      }));
    }
    root.append(wrap.wrap);
  }

  function renderKeyframes() {
    const props = ['opacity', 'scale', 'rotate', 'x', 'y'];
    if (clip.type === 'video') props.push('speed');
    if (!props.includes(keyframeProp)) keyframeProp = 'opacity';
    const wrap = section('Keyframes', clip.keyframes ? `${Object.keys(clip.keyframes).length} animated` : 'none');

    wrap.body.append(field('Property', selectInput(keyframeProp, props.map((prop) => ({
      value: prop,
      label: KEYFRAME_LABELS[prop] ?? prop,
    })), (prop) => {
      keyframeProp = prop;
      renderInspectorNow?.();
    })));

    const value = currentValue(keyframeProp);
    const step = keyframeProp === 'speed' ? 0.05 : 0.01;
    const min = keyframeProp === 'scale' ? 0.05 : keyframeProp === 'speed' ? 0.1 : keyframeProp === 'opacity' ? 0 : -8;
    const max = keyframeProp === 'scale' ? 8 : keyframeProp === 'speed' ? 8 : keyframeProp === 'opacity' ? 1 : 8;
    wrap.body.append(field('Value', numberInput(Number(value.toFixed(3)), { min, max, step }, (next) => {
      writeValue(keyframeProp, next, `${KEYFRAME_LABELS[keyframeProp]} ${next}`);
    }), 'Changing a keyed property records a keyframe at the playhead.'));

    const row = el('div', 'btn-row');
    row.append(actionButton('Add keyframe', 'plus', () => {
      report(doc.setKeyframe(clip.id, keyframeProp, currentValue(keyframeProp), getTime()), 'Keyframe added');
    }, 'accent'));
    row.append(actionButton('Remove here', 'minus', () => {
      report(doc.removeKeyframe(clip.id, keyframeProp, getTime()), 'Keyframe removed');
    }));
    wrap.body.append(row);

    const list = clip.keyframes?.[keyframeProp] ?? [];
    if (list.length) {
      const dl = el('dl', 'kf-list');
      for (const keyframe of list) {
        const item = el('div');
        const value = el('dd', null, String(keyframe.v));
        const remove = el('button', 'icon-btn icon-btn--tiny');
        remove.type = 'button';
        remove.innerHTML = icon('trash', 11);
        remove.title = `Remove keyframe at ${(keyframe.t / 1000).toFixed(2)}s`;
        remove.addEventListener('click', () => {
          report(doc.removeKeyframe(clip.id, keyframeProp, clip.start + keyframe.t), 'Keyframe removed');
        });
        value.append(remove);
        item.append(el('dt', null, `${(keyframe.t / 1000).toFixed(2)}s`), value);
        dl.append(item);
      }
      wrap.body.append(dl);
    }

    if (clip.keyframes) {
      const chips = el('div', 'preset-chips');
      for (const [prop, entries] of Object.entries(clip.keyframes)) {
        const chip = el('button', 'preset-chip preset-chip--text');
        chip.type = 'button';
        chip.append(el('span', 'preset-chip__name', `${KEYFRAME_LABELS[prop] ?? prop} · ${entries.length}`));
        chip.title = `Clear ${prop} keyframes`;
        chip.append(el('span', 'preset-chip__x', '×'));
        chip.addEventListener('click', () => {
          report(doc.clearKeyframes(clip.id, prop), `${KEYFRAME_LABELS[prop] ?? prop} keyframes cleared`);
        });
        chips.append(chip);
      }
      wrap.body.append(chips);
    }
    root.append(wrap.wrap);
  }

  function renderAudio() {
    const item = (project.media ?? []).find((entry) => entry.id === clip.media);
    const wrap = section('Audio', item?.name ?? 'media');
    const grid = el('div', 'insp-grid');
    grid.append(field('Volume', numberInput(clip.volume ?? 1, { min: 0, max: 2, step: 0.05 }, (volume) => {
      report(doc.updateClip(clip.id, { volume }), 'Volume changed');
    })));
    grid.append(field('Fade in', numberInput(clip.fadeIn ?? 0, { min: 0, max: 10000, step: 50, unit: 'ms' }, (fadeIn) => {
      report(doc.updateClip(clip.id, { fadeIn }), 'Fade in changed');
    })));
    grid.append(field('Fade out', numberInput(clip.fadeOut ?? 0, { min: 0, max: 10000, step: 50, unit: 'ms' }, (fadeOut) => {
      report(doc.updateClip(clip.id, { fadeOut }), 'Fade out changed');
    })));
    grid.append(field('Trim in', numberInput(clip.trimStart ?? 0, { min: 0, max: 600000, step: 50, unit: 'ms' }, (trimStart) => {
      report(doc.updateClip(clip.id, { trimStart }), 'Trim in changed');
    })));
    wrap.body.append(grid);
    appendAudioProcessing(wrap.body);
    wrap.body.append(el('p', 'insp-note', 'Volume keyframes, fades, denoise and EQ are applied live and in the export.'));
    root.append(wrap.wrap);
  }

  /** Denoise and EQ controls shared by imported audio and synthesized SFX. */
  function appendAudioProcessing(body) {
    const denoise = clip.denoise ?? { amount: 0, highpass: 80, gate: 0 };
    body.append(el('p', 'insp-note', 'Denoise combines a high-pass filter with a level gate that closes between sounds.'));
    body.append(rangeField('Denoise', denoise.amount ?? 0, {
      min: 0, max: 1, step: 0.01, format: formatPercent,
    }, (amount) => report(doc.updateClip(clip.id, { denoise: { ...denoise, amount } }), 'Denoise changed')));
    body.append(rangeField('High-pass', denoise.highpass ?? 80, {
      min: 20, max: 400, step: 5, format: (v) => `${Math.round(v)} Hz`,
    }, (highpass) => report(doc.updateClip(clip.id, { denoise: { ...denoise, highpass } }), 'High-pass changed')));
    body.append(rangeField('Gate', denoise.gate ?? 0, {
      min: 0, max: 1, step: 0.01, format: formatPercent,
    }, (gate) => report(doc.updateClip(clip.id, { denoise: { ...denoise, gate } }), 'Noise gate changed')));

    const eq = clip.eq ?? { low: 0, mid: 0, high: 0 };
    const eqGrid = el('div', 'insp-grid');
    for (const [key, label] of [['low', 'Low'], ['mid', 'Mid'], ['high', 'High']]) {
      eqGrid.append(field(`${label} dB`, numberInput(eq[key] ?? 0, { min: -12, max: 12, step: 0.5, unit: 'dB' }, (value) => {
        report(doc.updateClip(clip.id, { eq: { ...eq, [key]: value } }), `${label} EQ changed`);
      })));
    }
    body.append(eqGrid);
  }

  // Re-binding the property picker needs a fresh panel; the caller supplies it.
  const renderInspectorNow = () => {
    const selection = doc.selection;
    createInspector({
      root, project: doc.raw, clip: selection?.clip ?? null, track: selection?.track ?? null,
      library, doc, getTime, getFrame, onStatus, onSave, onNewProject,
    });
  };

  function paramFields(assetId, values, onPatch) {
    const asset = library.byId.get(assetId);
    if (!asset?.params?.length) return [];
    const nodes = [];
    for (const param of asset.params) {
      const value = values[param.key] ?? param.default;
      if (param.type === 'boolean') {
        const label = el('label', 'check');
        const input = el('input');
        input.type = 'checkbox';
        input.checked = Boolean(value);
        input.addEventListener('change', () => onPatch({ ...values, [param.key]: input.checked }));
        label.append(input, el('span', null, param.label ?? param.key));
        nodes.push(label);
      } else if (param.type === 'enum') {
        nodes.push(field(param.label ?? param.key, selectInput(value, (param.options ?? []).map((option) => ({
          value: option,
          label: option,
        })), (next) => onPatch({ ...values, [param.key]: next }))));
      } else {
        nodes.push(field(param.label ?? param.key, numberInput(value, {
          min: param.min,
          max: param.max,
          step: param.step,
        }, (next) => onPatch({ ...values, [param.key]: next }))));
      }
      const hint = nodes[nodes.length - 1].querySelector('.field__hint');
      if (param.description && !hint) nodes[nodes.length - 1].append(el('span', 'field__hint', param.description));
    }
    return nodes;
  }

  if (!clip) renderProject();
  else renderClip();
}
