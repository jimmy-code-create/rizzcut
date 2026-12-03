/**
 * Caption import. Accepts an SRT or WebVTT file (or pasted text) and turns it
 * into text clips. Subtitles are already timed, so this needs no speech
 * recognition and no network: it is the honest offline version of auto captions.
 */

import { icon } from './icons.js';

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** "00:01:02,500" or "01:02.500" -> milliseconds. */
export function timeToMs(value) {
  const clean = String(value).trim().replace(',', '.');
  const parts = clean.split(':').map(Number);
  if (parts.some((part) => !Number.isFinite(part))) return 0;
  if (parts.length === 3) return Math.round((parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000);
  if (parts.length === 2) return Math.round((parts[0] * 60 + parts[1]) * 1000);
  return Math.round((parts[0] ?? 0) * 1000);
}

/** Parse SRT or WebVTT into [{start, end, text}]. */
export function parseCaptions(text) {
  const cues = [];
  const blocks = String(text ?? '')
    .replace(/\r/g, '')
    .replace(/^WEBVTT.*$/m, '')
    .split(/\n{2,}/);

  for (const block of blocks) {
    const lines = block.split('\n').map((line) => line.trim()).filter(Boolean);
    if (!lines.length) continue;
    const timingIndex = lines.findIndex((line) => line.includes('-->'));
    if (timingIndex === -1) continue;
    const [from, to] = lines[timingIndex].split('-->');
    const start = timeToMs(from);
    // The right-hand side starts with a space (" 00:00:02,000"), so trim before
    // splitting on the cue settings that WebVTT allows after the timestamp.
    const end = timeToMs(String(to ?? '').trim().split(/\s+/)[0]);
    const body = lines.slice(timingIndex + 1).join(' ').replace(/<[^>]+>/g, '').trim();
    if (!body || end <= start) continue;
    cues.push({ start, end, text: body });
  }
  return cues;
}

export function createCaptionsDialog({ onImport }) {
  const root = el('div', 'dialog');
  root.hidden = true;
  root.innerHTML = `
    <div class="dialog__backdrop" data-close></div>
    <div class="dialog__panel" role="dialog" aria-modal="true" aria-labelledby="captions-title">
      <header class="dialog__head">
        <div>
          <h2 id="captions-title">Import captions</h2>
          <p>SRT or WebVTT. Each cue becomes a caption clip on its own text track.</p>
        </div>
        <button class="icon-btn" type="button" data-close aria-label="Close captions dialog">${icon('close')}</button>
      </header>
      <div class="dialog__body">
        <div class="field">
          <span class="field__label">Subtitle file</span>
          <div class="btn-row">
            <button class="btn" type="button" id="captions-pick">${icon('drive')} Choose .srt / .vtt</button>
            <span class="insp-note" id="captions-file">No file chosen</span>
          </div>
          <input type="file" id="captions-input" accept=".srt,.vtt,text/plain" aria-label="Import captions file" hidden />
        </div>
        <div class="field">
          <span class="field__label">Or paste the subtitle text</span>
          <textarea class="inp inp--area" id="captions-text" rows="8" spellcheck="false" aria-label="Captions text"
            placeholder="1&#10;00:00:01,000 --> 00:00:03,000&#10;This is the first line."></textarea>
        </div>
        <p class="insp-note" id="captions-count">0 cues ready</p>
      </div>
      <footer class="dialog__foot">
        <span class="dialog__note">Captions land on a track called Captions</span>
        <button class="btn" type="button" data-close>Cancel</button>
        <button class="btn btn--accent" type="button" id="captions-import">Add captions</button>
      </footer>
    </div>
  `;
  document.body.append(root);

  const textarea = root.querySelector('#captions-text');
  const count = root.querySelector('#captions-count');
  const fileLabel = root.querySelector('#captions-file');
  const fileInput = root.querySelector('#captions-input');
  const importButton = root.querySelector('#captions-import');

  function refresh() {
    const cues = parseCaptions(textarea.value);
    count.textContent = `${cues.length} cue${cues.length === 1 ? '' : 's'} ready`;
    importButton.disabled = cues.length === 0;
  }

  textarea.addEventListener('input', refresh);
  root.querySelector('#captions-pick').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    textarea.value = await file.text();
    fileLabel.textContent = file.name;
    fileInput.value = '';
    refresh();
  });

  for (const node of root.querySelectorAll('[data-close]')) {
    node.addEventListener('click', () => {
      root.hidden = true;
    });
  }

  importButton.addEventListener('click', () => {
    const cues = parseCaptions(textarea.value);
    if (!cues.length) return;
    const result = onImport(cues);
    if (result?.ok) {
      root.hidden = true;
      textarea.value = '';
      fileLabel.textContent = 'No file chosen';
      refresh();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (root.hidden || event.key !== 'Escape') return;
    event.preventDefault();
    root.hidden = true;
  });

  refresh();
  return {
    open() {
      root.hidden = false;
      textarea.focus();
    },
    close() {
      root.hidden = true;
    },
  };
}
