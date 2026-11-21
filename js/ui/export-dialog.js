/**
 * Export settings. One dialog in front of MediaRecorder so the size, frame rate
 * and bitrate are chosen before the realtime recording starts, instead of being
 * hard-coded.
 */

import { QUALITY_PRESETS } from '../export/mediarecorder.js';
import { icon } from './icons.js';

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const RESOLUTIONS = [
  { id: 'full', scale: 1, label: 'Full' },
  { id: '720', scale: 0.6667, label: '720p' },
  { id: '480', scale: 0.5, label: '480p' },
];

export function createExportDialog({ onExport }) {
  const root = el('div', 'dialog');
  root.hidden = true;
  root.innerHTML = `
    <div class="dialog__backdrop" data-close></div>
    <div class="dialog__panel" role="dialog" aria-modal="true" aria-labelledby="export-title">
      <header class="dialog__head">
        <div>
          <h2 id="export-title">Export</h2>
          <p>Recorded in realtime from the same renderer and audio graph you are watching.</p>
        </div>
        <button class="icon-btn" type="button" data-close aria-label="Close export dialog">${icon('close')}</button>
      </header>
      <div class="dialog__body" id="export-body"></div>
      <footer class="dialog__foot">
        <span class="dialog__note" id="export-note">WebM · VP9 + Opus</span>
        <button class="btn" type="button" data-close>Cancel</button>
        <button class="btn btn--accent" type="button" id="export-start">Start export</button>
      </footer>
    </div>
  `;
  document.body.append(root);

  const body = root.querySelector('#export-body');
  const note = root.querySelector('#export-note');
  const startButton = root.querySelector('#export-start');

  let model = null;
  let resolution = RESOLUTIONS[0];
  let fps = null;
  let quality = QUALITY_PRESETS[1];
  let busy = false;

  function dims(scale) {
    const width = Math.round(model.width * scale);
    const height = Math.round(model.height * scale);
    return `${width} × ${height}`;
  }

  function render() {
    body.replaceChildren();
    if (!model) return;

    const resolutionField = el('div', 'field');
    resolutionField.append(el('span', 'field__label', 'Resolution'));
    const resolutionSeg = el('div', 'seg seg--wrap');
    for (const option of RESOLUTIONS) {
      const button = el('button', 'seg__btn', `${option.label} · ${dims(option.scale)}`);
      button.type = 'button';
      if (option.id === resolution.id) button.classList.add('is-active');
      button.addEventListener('click', () => {
        resolution = option;
        render();
      });
      resolutionSeg.append(button);
    }
    resolutionField.append(resolutionSeg);
    body.append(resolutionField);

    const grid = el('div', 'insp-grid');

    const fpsField = el('div', 'field');
    fpsField.append(el('span', 'field__label', 'Frame rate'));
    const fpsSelect = el('select', 'inp inp--select');
    for (const [value, label] of [[0, `Project · ${model.fps} fps`], [24, '24 fps'], [30, '30 fps'], [60, '60 fps']]) {
      const option = el('option', null, label);
      option.value = String(value);
      if ((fps ?? 0) === value) option.selected = true;
      fpsSelect.append(option);
    }
    fpsSelect.addEventListener('change', () => {
      fps = Number(fpsSelect.value) || null;
    });
    fpsField.append(fpsSelect);
    grid.append(fpsField);

    const qualityField = el('div', 'field');
    qualityField.append(el('span', 'field__label', 'Quality'));
    const qualitySelect = el('select', 'inp inp--select');
    for (const preset of QUALITY_PRESETS) {
      const option = el('option', null, `${preset.label} · ${(preset.bitrate / 1e6).toFixed(0)} Mbps`);
      option.value = preset.id;
      if (preset.id === quality.id) option.selected = true;
      qualitySelect.append(option);
    }
    qualitySelect.addEventListener('change', () => {
      quality = QUALITY_PRESETS.find((preset) => preset.id === qualitySelect.value) ?? QUALITY_PRESETS[1];
    });
    qualityField.append(qualitySelect);
    grid.append(qualityField);

    body.append(grid);

    const summary = el('ul', 'export-summary');
    const rows = [
      ['Length', `${(model.duration / 1000).toFixed(2)} s`],
      ['Size', `${dims(resolution.scale)} at ${fps ?? model.fps} fps`],
      ['Audio', model.audioTracks.length ? 'Mixed in realtime' : 'No audio tracks'],
      ['Estimated', `~${((quality.bitrate / 8) * (model.duration / 1000) / 1e6).toFixed(1)} MB`],
    ];
    for (const [key, value] of rows) {
      const row = el('li');
      row.append(el('span', null, key), el('strong', null, value));
      summary.append(row);
    }
    body.append(summary);
    note.textContent = `${resolution.label} · ${quality.label} · recording takes as long as the video`;
  }

  function close() {
    if (busy) return;
    root.hidden = true;
  }

  for (const node of root.querySelectorAll('[data-close]')) {
    node.addEventListener('click', close);
  }

  startButton.addEventListener('click', async () => {
    if (!model || busy) return;
    busy = true;
    startButton.disabled = true;
    startButton.textContent = 'Exporting…';
    try {
      await onExport({ scale: resolution.scale, fps: fps ?? model.fps, bitrate: quality.bitrate });
      root.hidden = true;
    } finally {
      busy = false;
      startButton.disabled = false;
      startButton.textContent = 'Start export';
    }
  });

  document.addEventListener('keydown', (event) => {
    if (root.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  });

  return {
    open(nextModel) {
      model = nextModel;
      fps = null;
      render();
      root.hidden = false;
      startButton.focus();
    },
    close,
    get isOpen() {
      return !root.hidden;
    },
  };
}
