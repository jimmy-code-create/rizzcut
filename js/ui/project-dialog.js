/**
 * New Project dialog. The options (template, format, frame rate, duration,
 * background, sound) are the same ones the format supports, and the preview is
 * the real renderer drawing the project the options would create.
 */

import { compileProject } from '../timeline/model.js';
import { CANVAS_SIZES } from '../timeline/validate.js';
import { createRenderer } from '../render/renderer.js';
import { BACKGROUNDS, DURATION_PRESETS, TEMPLATES, buildProject } from '../project/templates.js';

const FPS_VALUES = [24, 25, 30, 50, 60];

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const DEFAULT_STATE = () => ({
  name: 'Untitled project',
  template: 'titles',
  aspect: '16:9',
  fps: 30,
  duration: 10000,
  background: '#07070B',
  audio: true,
});

export function createProjectDialog({ root, library, onCreate }) {
  const els = {
    name: root.querySelector('#np-name'),
    templates: root.querySelector('#np-templates'),
    aspect: root.querySelector('#np-aspect'),
    fps: root.querySelector('#np-fps'),
    duration: root.querySelector('#np-duration'),
    presets: root.querySelector('#np-duration-presets'),
    backgrounds: root.querySelector('#np-bg'),
    custom: root.querySelector('#np-bg-custom'),
    audio: root.querySelector('#np-audio'),
    create: root.querySelector('#np-create'),
    summary: root.querySelector('#np-summary'),
    meta: root.querySelector('#np-meta'),
    frame: root.querySelector('#np-frame'),
    canvas: root.querySelector('#np-canvas'),
  };

  let state = DEFAULT_STATE();
  let frame = 0;
  let previewRenderer = null;
  let returnFocus = null;

  function focusables() {
    return [...root.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
    )].filter((node) => node.offsetParent !== null);
  }

  function buildStaticControls() {
    els.aspect.replaceChildren();
    for (const [value, label, dims] of [
      ['16:9', 'Landscape', '1920 × 1080'],
      ['9:16', 'Vertical', '1080 × 1920'],
      ['1:1', 'Square', '1080 × 1080'],
      ['4:5', 'Portrait', '1080 × 1350'],
    ]) {
      const button = el('button', 'seg__btn np-aspect');
      button.type = 'button';
      button.dataset.aspect = value;
      const glyph = el('span', 'np-aspect__glyph');
      glyph.dataset.aspect = value;
      button.append(glyph, el('span', null, label), el('span', 'np-aspect__dim', dims));
      button.addEventListener('click', () => {
        state.aspect = value;
        sync();
        updatePreview();
      });
      els.aspect.append(button);
    }

    els.fps.replaceChildren();
    for (const fps of FPS_VALUES) {
      const option = el('option', null, `${fps} fps`);
      option.value = String(fps);
      els.fps.append(option);
    }

    els.presets.replaceChildren();
    for (const ms of DURATION_PRESETS) {
      const button = el('button', 'chip-btn', `${ms / 1000}s`);
      button.type = 'button';
      button.dataset.duration = String(ms);
      button.addEventListener('click', () => {
        state.duration = ms;
        els.duration.value = String(ms);
        sync();
        updatePreview();
      });
      els.presets.append(button);
    }

    els.backgrounds.replaceChildren();
    for (const hex of BACKGROUNDS) {
      const button = el('button', 'bg-swatch');
      button.type = 'button';
      button.style.background = hex;
      button.title = hex;
      button.dataset.hex = hex;
      button.addEventListener('click', () => {
        state.background = hex;
        sync();
        updatePreview();
      });
      els.backgrounds.append(button);
    }
  }

  function renderTemplates() {
    els.templates.replaceChildren();
    for (const template of TEMPLATES) {
      const card = el('button', 'np-card');
      card.type = 'button';
      card.dataset.template = template.id;
      if (template.id === state.template) card.classList.add('is-active');
      card.append(
        el('span', 'np-card__tag', template.tag),
        el('strong', 'np-card__name', template.name),
        el('span', 'np-card__blurb', template.blurb),
      );
      card.addEventListener('click', () => {
        state.template = template.id;
        renderTemplates();
        updatePreview();
      });
      els.templates.append(card);
    }
  }

  function sync() {
    els.name.value = state.name;
    els.fps.value = String(state.fps);
    els.duration.value = String(state.duration);
    els.audio.checked = state.audio;
    els.custom.value = state.background.toLowerCase();
    els.frame.dataset.aspect = state.aspect;

    for (const button of els.aspect.querySelectorAll('.np-aspect')) {
      button.classList.toggle('is-active', button.dataset.aspect === state.aspect);
    }
    for (const button of els.presets.querySelectorAll('[data-duration]')) {
      button.classList.toggle('is-active', Number(button.dataset.duration) === state.duration);
    }
    for (const button of els.backgrounds.querySelectorAll('[data-hex]')) {
      button.classList.toggle('is-active', button.dataset.hex.toUpperCase() === state.background.toUpperCase());
    }
  }

  function updatePreview() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      let project = null;
      try {
        project = buildProject(state);
        previewRenderer?.dispose?.();
        previewRenderer = createRenderer(els.canvas, compileProject(project, library.byId));
        previewRenderer.renderAt(Math.min(600, project.duration * 0.15), { playing: false });
      } catch (error) {
        els.summary.textContent = `Preview failed: ${error.message}`;
        return;
      }

      const textCount = project.tracks.reduce(
        (sum, track) => sum + track.clips.filter((clip) => clip.type === 'text').length,
        0,
      );
      const soundCount = project.tracks.reduce(
        (sum, track) => sum + track.clips.filter((clip) => clip.type === 'audio').length,
        0,
      );
      const dims = CANVAS_SIZES[project.canvas.aspect] ?? CANVAS_SIZES['16:9'];
      const size = `${dims.width} × ${dims.height}`;
      els.meta.textContent = `${size} · ${project.canvas.fps} fps · ${(project.duration / 1000).toFixed(2)} s`;
      els.summary.textContent = `${textCount} title card${textCount === 1 ? '' : 's'} · ${soundCount} sound cue${soundCount === 1 ? '' : 's'} · ${project.tracks.length} tracks`;
    });
  }

  function open(overrides = {}) {
    state = { ...DEFAULT_STATE(), ...overrides };
    returnFocus = document.activeElement;
    renderTemplates();
    sync();
    updatePreview();
    root.hidden = false;
    document.body.classList.add('is-dialog-open');
    els.name.focus();
    els.name.select();
  }

  function close() {
    cancelAnimationFrame(frame);
    previewRenderer?.dispose?.();
    previewRenderer = null;
    root.hidden = true;
    document.body.classList.remove('is-dialog-open');
    returnFocus?.focus?.();
    returnFocus = null;
  }

  buildStaticControls();

  els.name.addEventListener('input', () => {
    state.name = els.name.value;
  });
  els.name.addEventListener('change', () => {
    state.name = els.name.value.trim() || 'Untitled project';
    els.name.value = state.name;
  });
  els.fps.addEventListener('change', () => {
    state.fps = Number(els.fps.value);
    updatePreview();
  });
  els.duration.addEventListener('change', () => {
    const value = Math.min(600000, Math.max(500, Math.round(Number(els.duration.value) || 10000)));
    state.duration = value;
    els.duration.value = String(value);
    sync();
    updatePreview();
  });
  els.custom.addEventListener('change', () => {
    state.background = els.custom.value.toUpperCase();
    sync();
    updatePreview();
  });
  els.audio.addEventListener('change', () => {
    state.audio = els.audio.checked;
    updatePreview();
  });
  els.create.addEventListener('click', () => {
    state.name = els.name.value.trim() || 'Untitled project';
    const project = buildProject(state);
    close();
    onCreate?.(project);
  });

  for (const node of root.querySelectorAll('[data-close]')) {
    node.addEventListener('click', close);
  }

  document.addEventListener('keydown', (event) => {
    if (root.hidden) return;
    if (event.key === 'Tab') {
      const list = focusables();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !root.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !root.contains(active))) {
        event.preventDefault();
        first.focus();
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      els.create.click();
    }
  });

  return { open, close };
}
