/**
 * Editor boot and wiring. The document owns the JSON, the renderer draws it,
 * the transport owns time, and the panels only read and ask. Everything else in
 * this file is the glue between those four and the chrome.
 */

import { AudioEngine } from './audio/engine.js';
import { downloadBlob, exportProject } from './export/mediarecorder.js';
import { createRenderer } from './render/renderer.js';
import { createDocument } from './project/doc.js';
import { installAiBridge } from './ai/bridge.js';
import { createMediaRegistry } from './project/media.js';
import { loadLibrary } from './timeline/library.js';
import { createCaptionsDialog } from './ui/captions-dialog.js';
import { createExportDialog } from './ui/export-dialog.js';
import { createInspector } from './ui/inspector.js';
import { createMediaPanel } from './ui/media-panel.js';
import { initMobile } from './ui/mobile.js';
import { createProjectDialog } from './ui/project-dialog.js';
import { createQuickEdit } from './ui/quick-edit.js';
import { initTour } from './ui/tour.js';
import { createShell } from './ui/shell.js';
import { createTimelineView } from './ui/timeline.js';
import { createTransport } from './ui/transport.js';
import { icon, mountIcons } from './ui/icons.js';

const EXAMPLES = {
  promo: 'examples/01-promo-16x9.json',
  reel: 'examples/02-reel-9x16.json',
  pack: 'examples/03-motion-pack.json',
  lab: 'examples/04-effects-lab.json',
  ai: 'examples/05-ai-showcase.json',
  suite: 'examples/06-grading-lab.json',
};

const els = {
  preview: document.getElementById('preview'),
  stage: document.getElementById('stage'),
  canvasWrap: document.querySelector('.monitor__canvas-wrap'),
  guides: document.getElementById('guides'),
  timecode: document.getElementById('timecode'),
  durationLabel: document.getElementById('duration-label'),
  monitorFps: document.getElementById('monitor-fps'),
  viewScale: document.getElementById('view-scale'),
  play: document.getElementById('play'),
  restart: document.getElementById('restart'),
  prevFrame: document.getElementById('prev-frame'),
  nextFrame: document.getElementById('next-frame'),
  goEnd: document.getElementById('go-end'),
  scrub: document.getElementById('scrub'),
  viewSafe: document.getElementById('view-safe'),
  exportButton: document.getElementById('export'),
  exportLabel: document.getElementById('export-label'),
  undo: document.getElementById('undo'),
  redo: document.getElementById('redo'),
  mediaBody: document.getElementById('media-body'),
  inspectorBody: document.getElementById('inspector-body'),
  timeline: document.getElementById('timeline'),
  tlMeta: document.getElementById('tl-meta'),
  tlZoom: document.getElementById('tl-zoom'),
  tlZoomLabel: document.getElementById('tl-zoom-label'),
  tlSnap: document.getElementById('tl-snap'),
  snapRail: document.getElementById('snap-rail'),
  tabProject: document.getElementById('tab-project'),
  tabLibrary: document.getElementById('tab-library'),
  projectDialog: document.getElementById('project-dialog'),
  fileInput: document.getElementById('file-input'),
  stageEl: document.getElementById('stage'),
};

const registry = createMediaRegistry();

const state = {
  library: null,
  doc: null,
  shell: null,
  media: null,
  dialog: null,
  exportDialog: null,
  captionsDialog: null,
  renderer: null,
  transport: null,
  timeline: null,
  mobile: null,
  tour: null,
  quick: null,
  registry,
  pendingRelink: null,
  audio: new AudioEngine((item) => registry.srcFor(item)),
  lastModel: null,
  time: 0,
  playing: false,
  exporting: false,
  pxPerSecond: window.innerWidth < 720 ? 50 : 90,
  snap: true,
  guides: false,
  posterPending: false,
  posterTime: null,
};

/* -------------------------------------------------------------------------- */
/* formatting                                                                 */
/* -------------------------------------------------------------------------- */

function formatTime(ms) {
  const total = Math.max(0, Math.round(ms));
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const millis = total % 1000;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

function formatTimecode(ms, fps) {
  const rate = fps || 30;
  const frame = Math.max(0, Math.round((ms / 1000) * rate));
  const frames = frame % rate;
  const totalSeconds = Math.floor(frame / rate);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}

function setStatus(message, tone = 'idle') {
  state.shell?.setStatus(message, tone);
}

/* -------------------------------------------------------------------------- */
/* monitor                                                                    */
/* -------------------------------------------------------------------------- */

function paintFrame(time, playing) {
  if (!state.renderer) return;
  state.renderer.renderAt(Math.min(Math.max(0, time), state.renderer.model.duration), { playing });
}

function fitMonitor() {
  const model = state.doc?.model;
  if (!model || !els.stage) return;
  const rect = els.stage.getBoundingClientRect();
  if (rect.width < 40 || rect.height < 40) return;
  const scale = Math.min((rect.width - 28) / model.width, (rect.height - 28) / model.height);
  const safeScale = Math.max(0.04, scale);
  els.canvasWrap.style.width = `${Math.round(model.width * safeScale)}px`;
  els.canvasWrap.style.height = `${Math.round(model.height * safeScale)}px`;
  els.viewScale.textContent = `${Math.round(safeScale * 100)}%`;
}

function updateClock() {
  els.timecode.textContent = formatTimecode(state.time, state.doc?.model?.fps ?? 30);
  els.timecode.title = 'minutes:seconds:frames';
  els.scrub.value = String(Math.round(state.time));
  state.timeline?.setTime(state.time);
  els.play.innerHTML = icon(state.playing ? 'pause' : 'play');
  els.play.dataset.state = state.playing ? 'playing' : 'paused';
  els.play.setAttribute('aria-label', state.playing ? 'Pause' : 'Play');
}

/* -------------------------------------------------------------------------- */
/* sync                                                                       */
/* -------------------------------------------------------------------------- */

function renderChrome(model) {
  state.shell?.setDocument({
    name: model.project.name,
    aspect: model.aspect,
    fps: model.fps,
    dirty: state.doc.dirty,
  });
  els.monitorFps.textContent = `${model.fps} fps`;
  els.durationLabel.textContent = `/ ${formatTime(model.duration)}`;
  els.scrub.max = String(model.duration);
  els.tlMeta.textContent = `${model.tracks.length} track${model.tracks.length === 1 ? '' : 's'} · ${state.doc.clipCount} clip${state.doc.clipCount === 1 ? '' : 's'}`;
  els.undo.disabled = !state.doc.canUndo;
  els.redo.disabled = !state.doc.canRedo;
}

function renderTimeline(model) {
  if (!model) return;
  const scrollLeft = els.timeline.querySelector('.tl__scroll')?.scrollLeft ?? 0;
  state.timeline?.dispose();
  state.timeline = createTimelineView({
    root: els.timeline,
    model,
    selectionId: state.doc.selection?.clip.id ?? null,
    time: state.time,
    pxPerSecond: state.pxPerSecond,
    snap: state.snap,
    scrollLeft,
    onSeek: seek,
    onSelect: (clipId) => {
      commitActiveField();
      state.doc.selectClip(clipId);
    },
    onClipChange: (clipId, patch) => {
      const result = state.doc.updateClip(clipId, patch);
      setStatus(result.ok ? 'Clip timing changed' : result.message, result.ok ? 'ok' : 'error');
      if (!result.ok) renderTimeline(state.doc.model);
    },
    onClipMove: (clipId, trackId, patch) => {
      const trackName = state.doc.model.tracks.find((track) => track.id === trackId)?.name ?? 'another track';
      const result = state.doc.moveClipToTrack(clipId, trackId, patch.start);
      setStatus(result.ok ? `Clip moved to ${trackName}` : result.message, result.ok ? 'ok' : 'error');
      if (!result.ok) renderTimeline(state.doc.model);
    },
    onZoom: (next) => setZoom(next),
    onMute: (trackId) => {
      const result = state.doc.setTrackMuted(trackId);
      setStatus(result.ok ? 'Track mute toggled' : result.message, result.ok ? 'ok' : 'error');
    },
    onFlag: (trackId, key, value) => {
      const result = state.doc.setTrackFlag(trackId, key, value);
      setStatus(result.ok ? `${key} ${value ? 'on' : 'off'}` : result.message, result.ok ? 'ok' : 'error');
    },
  });
}

function renderInspector() {
  if (!state.doc?.model) return;
  const selection = state.doc.selection;
  createInspector({
    root: els.inspectorBody,
    project: state.doc.raw,
    clip: selection?.clip ?? null,
    track: selection?.track ?? null,
    library: state.library,
    doc: state.doc,
    getTime: () => state.time,
    getFrame: () => els.preview,
    onStatus: ({ tone, message }) => setStatus(message, tone),
    onSave: saveProject,
    onNewProject: openNewProject,
  });
}

function renderAll() {
  const model = state.doc?.model;
  if (!model) return;

  if (model !== state.lastModel) {
    state.lastModel = model;
    state.renderer?.dispose();
    state.renderer = createRenderer(els.preview, model, { resolveSrc: (item) => registry.srcFor(item) });
    state.transport?.setDuration(model.duration);
    state.time = Math.min(state.time, model.duration);
    fitMonitor();

    if (state.posterPending) {
      state.posterPending = false;
      // Open on a representative frame so entrance animations are not a blank canvas.
      state.posterTime = Math.min(600, model.duration * 0.15);
      state.time = state.posterTime;
      state.transport.seek(state.posterTime);
      paintFrame(state.posterTime, false);
    } else {
      paintFrame(state.time, false);
    }

    renderTimeline(model);
  } else {
    state.timeline?.setSelection(state.doc.selection?.clip.id ?? null);
  }

  renderChrome(model);
  updateClock();
  renderInspector();
  state.quick?.setTime(state.time);
  state.quick?.sync();
  state.media?.refresh({
    project: state.doc.raw,
    model,
    selection: state.doc.selection,
  });
}

/* -------------------------------------------------------------------------- */
/* transport                                                                  */
/* -------------------------------------------------------------------------- */

function seek(ms) {
  if (!state.doc?.model) return;
  state.posterTime = null;
  const wasPlaying = state.transport.playing;
  const next = Math.min(Math.max(0, ms), state.doc.model.duration);
  state.transport.seek(next);
  if (wasPlaying) {
    state.audio.stop();
    state.audio.play(state.doc.model, next);
  }
}

async function togglePlay() {
  if (!state.doc?.model || !state.renderer || state.exporting) return;
  const model = state.doc.model;

  if (state.transport.playing) {
    state.transport.pause();
    state.audio.stop();
    return;
  }

  const atPoster = state.posterTime !== null && Math.abs(state.time - state.posterTime) < 1;
  const from = atPoster || state.time >= model.duration - 40 ? 0 : state.time;
  state.posterTime = null;
  state.transport.seek(from);

  try {
    await state.audio.ensure();
    await state.audio.prepare(model);
    state.audio.play(model, from);
  } catch (error) {
    setStatus(`Audio unavailable: ${error.message}`, 'warn');
  }
  state.transport.play();
}

function pause() {
  state.transport?.pause();
  state.audio.stop();
}

/* -------------------------------------------------------------------------- */
/* editing actions                                                            */
/* -------------------------------------------------------------------------- */

function addText() {
  if (!state.doc?.raw) return;
  const result = state.doc.addTextClip(state.time);
  setStatus(result.ok ? 'Title added at the playhead' : result.message, result.ok ? 'ok' : 'error');
}

function addSound() {
  if (!state.doc?.raw) return;
  const result = state.doc.addSoundClip('sfx/whoosh', state.time);
  setStatus(result.ok ? 'Whoosh added at the playhead' : result.message, result.ok ? 'ok' : 'error');
}

function splitSelection() {
  const selection = state.doc?.selection;
  if (!selection) {
    setStatus('Select a clip to split', 'warn');
    return;
  }
  const result = state.doc.splitClip(selection.clip.id, state.time);
  setStatus(result.ok ? 'Clip split at the playhead' : result.message, result.ok ? 'ok' : 'error');
}

function duplicateSelection() {
  const selection = state.doc?.selection;
  if (!selection) {
    setStatus('Select a clip to duplicate', 'warn');
    return;
  }
  const result = state.doc.duplicateClip(selection.clip.id);
  setStatus(result.ok ? 'Clip duplicated' : result.message, result.ok ? 'ok' : 'error');
}

function deleteSelection() {
  const selection = state.doc?.selection;
  if (!selection) {
    setStatus('Select a clip to delete', 'warn');
    return;
  }
  const result = state.doc.deleteClip(selection.clip.id);
  setStatus(result.ok ? 'Clip deleted' : result.message, result.ok ? 'ok' : 'error');
}

function setMediaTab(next) {
  els.tabProject.classList.toggle('is-active', next === 'project');
  els.tabLibrary.classList.toggle('is-active', next === 'library');
  els.tabProject.setAttribute('aria-selected', String(next === 'project'));
  els.tabLibrary.setAttribute('aria-selected', String(next === 'library'));
  state.media?.setTab(next);
}

function handleTool(tool) {
  if (tool === 'text') {
    addText();
  } else if (tool === 'razor') {
    splitSelection();
  } else if (tool === 'audio') {
    setMediaTab('library');
    state.mobile?.openSheet('media');
    setStatus('Pick a sound or a music bed to drop at the playhead', 'idle');
  } else if (tool === 'adjust') {
    // On a phone the selected clip gets the quick panel, not the full form.
    if (state.mobile?.isMobile() && state.doc.selection) state.quick?.open('transform');
    else state.mobile?.openSheet('inspector');
  } else if (tool === 'effects') {
    state.mobile?.openSheet('inspector');
  } else if (tool === 'learn') {
    state.tour?.openGallery();
  } else {
    setStatus('Selection tool', 'idle');
  }
}

function toggleGuides() {
  state.guides = !state.guides;
  els.guides.hidden = !state.guides;
  els.viewSafe.classList.toggle('is-active', state.guides);
  setStatus(state.guides ? 'Safe guides on' : 'Safe guides off', 'idle');
}

function syncZoomControl() {
  els.tlZoom.value = String(state.pxPerSecond);
  els.tlZoomLabel.textContent = `${state.pxPerSecond} px/s`;
}

function setZoom(value) {
  const next = Math.min(320, Math.max(20, Math.round(value / 10) * 10));
  state.pxPerSecond = next;
  els.tlZoom.value = String(next);
  els.tlZoomLabel.textContent = `${next} px/s`;
  if (state.doc?.model) renderTimeline(state.doc.model);
}

function toggleSnap() {
  state.snap = !state.snap;
  els.tlSnap.classList.toggle('is-active', state.snap);
  els.snapRail.classList.toggle('is-active', state.snap);
  setStatus(state.snap ? 'Snapping on' : 'Snapping off', 'idle');
  if (state.doc?.model) renderTimeline(state.doc.model);
}

function applyAsset(assetId) {
  const asset = state.library.byId.get(assetId);
  if (!asset) return;
  const selection = state.doc.selection;

  if (asset.category === 'text-animation') {
    if (!selection || selection.clip.type !== 'text') {
      setStatus('Select a text clip before applying an animation', 'warn');
      return;
    }
    const result = state.doc.setAnimation(selection.clip.id, 'animateIn', assetId, asset.indexEntry?.duration?.default);
    setStatus(result.ok ? `“${asset.name}” applied` : result.message, result.ok ? 'ok' : 'error');
    return;
  }

  if (asset.category === 'transition') {
    if (!selection || selection.clip.type === 'audio') {
      setStatus('Select a text or media clip before applying a transition', 'warn');
      return;
    }
    const result = state.doc.setAnimation(selection.clip.id, 'transitionIn', assetId, asset.indexEntry?.duration?.default);
    setStatus(result.ok ? `“${asset.name}” applied` : result.message, result.ok ? 'ok' : 'error');
    return;
  }

  const result = state.doc.addSoundClip(assetId, state.time);
  setStatus(result.ok ? `“${asset.name}” added at the playhead` : result.message, result.ok ? 'ok' : 'error');
}

/* -------------------------------------------------------------------------- */
/* project files                                                              */
/* -------------------------------------------------------------------------- */

function markPoster() {
  state.posterPending = true;
  state.posterTime = null;
  state.time = 0;
  state.transport.seek(0);
}

async function loadProject(json, label, { markSaved = true } = {}) {
  if (!state.doc) return false;
  pause();
  markPoster();
  const result = state.doc.load(json, label, { markSaved });
  if (!result.ok) {
    state.posterPending = false;
    const first = result.errors[0];
    setStatus(`Not loaded — ${first ? `${first.path || 'project'}: ${first.message}` : 'invalid project'}`, 'error');
    return false;
  }
  setStatus(`Loaded ${label}`, 'ok');
  return true;
}

async function loadExample(key) {
  const file = EXAMPLES[key];
  if (!file) return;
  setStatus(`Loading ${file}…`, 'busy');
  try {
    const response = await fetch(file);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    await loadProject(await response.json(), file, { markSaved: true });
  } catch (error) {
    setStatus(`Could not load ${file}: ${error.message}`, 'error');
  }
}

function saveProject() {
  if (!state.doc?.raw) return;
  const raw = state.doc.raw;
  const blob = new Blob([JSON.stringify(raw, null, 2)], { type: 'application/json' });
  downloadBlob(blob, `${raw.id}.json`);
  state.doc.markSaved();
  setStatus(`Saved ${raw.id}.json`, 'ok');
}

function openProject() {
  els.fileInput.click();
}

function openNewProject() {
  pause();
  state.dialog?.open();
}

/* -------------------------------------------------------------------------- */
/* export                                                                     */
/* -------------------------------------------------------------------------- */

function handleExport() {
  const model = state.doc?.model;
  if (!model || state.exporting) return;
  pause();
  state.exportDialog?.open(model);
}

async function runExport({ scale = 1, fps = null, bitrate = 12_000_000 } = {}) {
  const model = state.doc?.model;
  if (!model || !state.renderer || state.exporting) return;

  pause();
  state.exporting = true;
  els.exportButton.disabled = true;
  els.exportLabel.textContent = '0%';
  setStatus('Preparing export…', 'busy');

  try {
    const { blob, extension, mimeType } = await exportProject({
      canvas: els.preview,
      model,
      renderer: state.renderer,
      audio: state.audio,
      scale,
      fps,
      bitrate,
      onPhase: (text) => setStatus(text, 'busy'),
      onProgress: (progress) => {
        const percent = Math.round(progress * 100);
        els.exportLabel.textContent = `${percent}%`;
        setStatus(`Recording ${percent}%`, 'busy');
      },
    });

    const filename = `${model.project.id}.${extension}`;
    downloadBlob(blob, filename);
    setStatus(`Exported ${filename} · ${(blob.size / 1e6).toFixed(1)} MB · ${mimeType}`, 'ok');
  } catch (error) {
    setStatus(`Export failed: ${error.message}`, 'error');
  } finally {
    state.exporting = false;
    els.exportButton.disabled = false;
    els.exportLabel.textContent = 'Export';
    paintFrame(state.time, false);
    updateClock();
  }
}

/* -------------------------------------------------------------------------- */
/* media                                                                      */
/* -------------------------------------------------------------------------- */

async function importMedia(files) {
  const list = [...files].filter(Boolean);
  if (!list.length || !state.doc?.raw) return;
  setStatus(`Reading ${list.length} file${list.length === 1 ? '' : 's'}…`, 'busy');

  const { items, skipped } = await registry.importFiles(list, {
    onProgress: (done, total, name) => {
      if (total > 1) setStatus(`Reading ${done}/${total} · ${name}`, 'busy');
    },
  });
  if (!items.length) {
    const first = skipped[0];
    setStatus(
      first ? `Nothing imported — ${first.name}: ${first.reason}` : 'Nothing importable in that drop',
      'warn',
    );
    return;
  }

  const added = state.doc.addMedia(items);
  if (!added.ok) {
    setStatus(`Could not add media — ${added.message}`, 'error');
    return;
  }

  // Place files one after another from the playhead: dropping five clips should
  // never stack all five on one frame. Anything that does not fit stays in the
  // bin, one click away from the timeline.
  let cursor = state.time;
  const created = [];
  for (const item of items) {
    const result = state.doc.addMediaClip(item.id, cursor);
    if (!result.ok) continue;
    const clip = state.doc.raw.tracks
      .flatMap((track) => track.clips)
      .find((entry) => entry.id === result.created);
    if (!clip) continue;
    created.push(clip);
    cursor = clip.start + clip.duration;
    if (cursor >= state.doc.raw.duration) cursor = 0;
  }

  state.media?.setTab('project');
  els.tabProject.classList.add('is-active');
  els.tabLibrary.classList.remove('is-active');
  els.tabProject.setAttribute('aria-selected', 'true');
  els.tabLibrary.setAttribute('aria-selected', 'false');

  if (created.length) {
    state.doc.selectClip(created[0].id);
    seek(created[0].start);
  }

  const count = items.length;
  const note = skipped.length
    ? ` · skipped ${skipped.length}: ${skipped.map((entry) => `${entry.name} (${entry.reason})`).join(', ')}`
    : '';
  const placement = created.length === count
    ? `${count} on the timeline`
    : created.length
      ? `${created.length} of ${count} on the timeline, the rest in the bin`
      : 'in the bin — no room at the playhead, click one to place it';
  setStatus(`Imported ${count} file${count === 1 ? '' : 's'} · ${placement}${note}`, skipped.length ? 'warn' : 'ok');
}

async function relinkMedia(mediaId, file) {
  if (!file) return;
  const result = await registry.relink(mediaId, file);
  if (!result.ok) {
    setStatus(result.message, 'error');
    return;
  }
  state.audio.mediaBuffers.clear();
  state.renderer?.invalidateMedia();
  paintFrame(state.time, false);
  state.media?.refresh({ project: state.doc.raw, model: state.doc.model, selection: state.doc.selection });
  setStatus(`Relinked ${file.name}`, 'ok');
}

/* -------------------------------------------------------------------------- */
/* actions                                                                    */
/* -------------------------------------------------------------------------- */

const actions = {
  'new-project': openNewProject,
  'open-project': openProject,
  'save-project': saveProject,
  'example-promo': () => loadExample('promo'),
  'example-reel': () => loadExample('reel'),
  'example-pack': () => loadExample('pack'),
  'example-lab': () => loadExample('lab'),
  'example-ai': () => loadExample('ai'),
  'example-suite': () => loadExample('suite'),
  export: handleExport,
  undo: () => {
    if (state.doc?.undo()) setStatus('Undo', 'ok');
  },
  redo: () => {
    if (state.doc?.redo()) setStatus('Redo', 'ok');
  },
  'add-text': addText,
  'add-sound': addSound,
  'import-media': () => state.mediaInput?.click(),
  'import-audio': () => state.audioInput?.click(),
  'import-captions': () => state.captionsDialog?.open(),
  freeze: () => {
    const selection = state.doc?.selection;
    if (!selection) return setStatus('Select a video clip to freeze', 'warn');
    const result = state.doc.freezeFrame(selection.clip.id, state.time);
    setStatus(result.ok ? 'Frame frozen' : result.message, result.ok ? 'ok' : 'error');
  },
  reverse: () => {
    const selection = state.doc?.selection;
    if (!selection) return setStatus('Select a video clip to reverse', 'warn');
    const result = state.doc.reverseClip(selection.clip.id);
    setStatus(result.ok ? 'Direction changed' : result.message, result.ok ? 'ok' : 'error');
  },
  'detach-audio': () => {
    const selection = state.doc?.selection;
    if (!selection) return setStatus('Select a video clip first', 'warn');
    const result = state.doc.detachAudio(selection.clip.id);
    setStatus(result.ok ? 'Audio detached to its own clip' : result.message, result.ok ? 'ok' : 'error');
  },
  split: splitSelection,
  duplicate: duplicateSelection,
  delete: deleteSelection,
  'toggle-media': () => (state.mobile?.isMobile() ? state.mobile.openSheet('media') : state.shell?.toggleMedia()),
  'toggle-inspector': () => (state.mobile?.isMobile() ? state.mobile.openSheet('inspector') : state.shell?.toggleInspector()),
  tutorials: () => state.tour?.openGallery(),
  tour: () => state.tour?.start(0),
  'toggle-guides': toggleGuides,
  'fit-monitor': fitMonitor,
  'zoom-in': () => setZoom(state.pxPerSecond + 20),
  'zoom-out': () => setZoom(state.pxPerSecond - 20),
  'toggle-snap': toggleSnap,
  shortcuts: () => state.shell?.openShortcuts(),
  'test-page': () => window.open('test.html', '_blank', 'noopener'),
  'format-docs': () => window.open('docs/TIMELINE.md', '_blank', 'noopener'),
  roadmap: () => window.open('docs/ROADMAP.md', '_blank', 'noopener'),
};

/* -------------------------------------------------------------------------- */
/* input                                                                      */
/* -------------------------------------------------------------------------- */

function isTyping(target) {
  return target instanceof HTMLInputElement
    || target instanceof HTMLTextAreaElement
    || target instanceof HTMLSelectElement
    || target?.isContentEditable;
}

/** Flush a focused property field before changing selection, so typing is not lost. */
function commitActiveField() {
  const active = document.activeElement;
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement || active instanceof HTMLSelectElement) {
    active.blur();
  }
}

function bindKeyboard() {
  document.addEventListener('keydown', (event) => {
    if (els.projectDialog && !els.projectDialog.hidden) return;
    if (!state.doc?.model) return;

    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();

    // File and history shortcuts work even while an inspector field has focus.
    if (mod) {
      if (key === 'n') {
        event.preventDefault();
        openNewProject();
      } else if (key === 'o') {
        event.preventDefault();
        openProject();
      } else if (key === 's') {
        event.preventDefault();
        saveProject();
      } else if (key === 'z') {
        event.preventDefault();
        if (event.shiftKey) actions.redo();
        else actions.undo();
      } else if (key === 'y') {
        event.preventDefault();
        actions.redo();
      } else if (key === 'd') {
        event.preventDefault();
        duplicateSelection();
      }
      return;
    }

    if (isTyping(event.target)) return;

    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (state.doc.selection) {
        event.preventDefault();
        deleteSelection();
      }
    } else if (event.code === 'Space') {
      event.preventDefault();
      togglePlay();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if (event.altKey) {
        const rate = state.doc.model.fps;
        const frame = Math.round(state.time / (1000 / rate));
        seek((frame - 1) * (1000 / rate));
      } else seek(state.time - (event.shiftKey ? 1000 : 100));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      if (event.altKey) {
        const rate = state.doc.model.fps;
        const frame = Math.round(state.time / (1000 / rate));
        seek((frame + 1) * (1000 / rate));
      } else seek(state.time + (event.shiftKey ? 1000 : 100));
    } else if (event.key === 'Home') {
      event.preventDefault();
      seek(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      seek(state.doc.model.duration);
    } else if (key === 'v') {
      state.shell?.setTool('select');
      setStatus('Selection tool', 'idle');
    } else if (key === 't') {
      addText();
    } else if (key === 's') {
      addSound();
    } else if (key === 'c') {
      splitSelection();
    } else if (key === 'g') {
      toggleGuides();
    } else if (key === 'm') {
      state.shell?.toggleMedia();
    } else if (key === 'i') {
      state.shell?.toggleInspector();
    } else if (event.key === 'Escape') {
      state.doc.selectClip(null);
    }
  });
}

function bindChrome() {
  els.play.addEventListener('click', togglePlay);
  els.restart.addEventListener('click', () => seek(0));
  els.goEnd.addEventListener('click', () => seek(state.doc?.model?.duration ?? 0));
  const stepFrames = (count) => {
    const rate = state.doc?.model?.fps ?? 30;
    const frameMs = 1000 / rate;
    const current = Math.round(state.time / frameMs);
    seek((current + count) * frameMs);
  };
  els.prevFrame.addEventListener('click', () => stepFrames(-1));
  els.nextFrame.addEventListener('click', () => stepFrames(1));
  els.scrub.addEventListener('input', () => seek(Number(els.scrub.value)));

  // Drag the selected layer directly on the monitor. With an overlay it moves
  // the picture-in-picture rectangle; otherwise it moves the layer transform.
  // A finger must travel a few pixels first so taps stay taps, and a second
  // finger turns the same gesture into a pinch-to-scale.
  const clampNum = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
  let canvasDrag = null;
  let canvasGestureOpen = false;
  const canvasPointers = new Map();

  const canvasPoint = (event) => {
    const rect = els.preview.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / Math.max(1, rect.width),
      y: (event.clientY - rect.top) / Math.max(1, rect.height),
      width: rect.width,
    };
  };

  const canvasTransform = (clip) => ({ x: 0, y: 0, scale: 1, ...(clip.transform ?? {}) });

  const openCanvasGesture = (kind, seed = {}) => {
    const selection = state.doc?.selection;
    if (!selection) return false;
    state.doc.beginGesture();
    canvasGestureOpen = true;
    canvasDrag = {
      kind,
      id: selection.clip.id,
      overlay: selection.clip.overlay ? { ...selection.clip.overlay } : null,
      transform: canvasTransform(selection.clip),
      ...seed,
    };
    els.preview.style.cursor = 'grabbing';
    return true;
  };

  const endCanvasDrag = (moved = true) => {
    canvasPointers.clear();
    if (canvasGestureOpen) {
      state.doc.endGesture();
      if (moved) setStatus('Layer moved', 'ok');
    }
    canvasGestureOpen = false;
    canvasDrag = null;
    els.preview.style.cursor = '';
  };

  els.preview.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const selection = state.doc?.selection;
    if (!selection) return;
    if (selection.track.locked) {
      setStatus('That track is locked. Unlock it in the timeline to move the layer.', 'warn');
      return;
    }
    const point = canvasPoint(event);
    const overlay = selection.clip.overlay;
    if (overlay) {
      const inside = point.x >= overlay.x && point.x <= overlay.x + overlay.width
        && point.y >= overlay.y && point.y <= overlay.y + overlay.height;
      if (!inside) return;
    }
    canvasPointers.set(event.pointerId, point);
    els.preview.setPointerCapture?.(event.pointerId);

    if (canvasPointers.size === 2) {
      const [a, b] = [...canvasPointers.values()];
      openCanvasGesture('pinch', {
        baseDistance: Math.max(0.01, Math.hypot(a.x - b.x, a.y - b.y)),
        midpoint: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      });
      event.preventDefault();
      return;
    }
    if (canvasPointers.size > 2) return;

    // Not a gesture yet: remember where the pointer landed and wait for travel.
    canvasDrag = {
      kind: 'pending',
      start: point,
      pointerId: event.pointerId,
      isTouch: event.pointerType !== 'mouse',
      overlay: overlay ? { ...overlay } : null,
      transform: canvasTransform(selection.clip),
    };
  });

  els.preview.addEventListener('pointermove', (event) => {
    if (!canvasDrag) return;
    const point = canvasPoint(event);
    if (canvasPointers.has(event.pointerId)) canvasPointers.set(event.pointerId, point);

    if (canvasDrag.kind === 'pinch') {
      if (canvasPointers.size < 2) return;
      const [a, b] = [...canvasPointers.values()];
      const distance = Math.max(0.01, Math.hypot(a.x - b.x, a.y - b.y));
      const pinch = distance / canvasDrag.baseDistance;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const dx = mid.x - canvasDrag.midpoint.x;
      const dy = mid.y - canvasDrag.midpoint.y;
      if (canvasDrag.overlay) {
        const o = canvasDrag.overlay;
        const width = clampNum((o.width ?? 0.38) * pinch, 0.05, 1);
        const height = clampNum((o.height ?? 0.38) * pinch, 0.05, 1);
        state.doc.updateClip(canvasDrag.id, {
          overlay: {
            ...o,
            x: clampNum((o.x ?? 0) + dx, 0, 1 - width),
            y: clampNum((o.y ?? 0) + dy, 0, 1 - height),
            width,
            height,
          },
        }, false);
      } else {
        state.doc.updateClip(canvasDrag.id, {
          transform: {
            ...canvasDrag.transform,
            scale: clampNum(canvasDrag.transform.scale * pinch, 0.05, 4),
            x: clampNum(canvasDrag.transform.x + dx, -2, 2),
            y: clampNum(canvasDrag.transform.y + dy, -2, 2),
          },
        }, false);
      }
      return;
    }

    if (canvasDrag.kind === 'pending') {
      const travelPx = Math.hypot(point.x - canvasDrag.start.x, point.y - canvasDrag.start.y) * point.width;
      const threshold = canvasDrag.isTouch ? 7 : 3;
      if (travelPx < threshold) return;
      const seed = { start: canvasDrag.start, overlay: canvasDrag.overlay, transform: canvasDrag.transform, isTouch: canvasDrag.isTouch };
      if (!openCanvasGesture('move', seed)) return;
      if (event.cancelable) event.preventDefault();
    }

    const dx = point.x - canvasDrag.start.x;
    const dy = point.y - canvasDrag.start.y;
    if (canvasDrag.overlay) {
      const o = canvasDrag.overlay;
      let width = o.width ?? 0.38;
      let height = o.height ?? 0.38;
      if (event.shiftKey) {
        const ratio = height / Math.max(0.01, width);
        width = Math.max(0.05, Math.min(1 - (o.x ?? 0), width + dx));
        height = Math.max(0.05, Math.min(1 - (o.y ?? 0), width * ratio));
      }
      const x = Math.max(0, Math.min(1 - width, (o.x ?? 0) + (event.shiftKey ? 0 : dx)));
      const y = Math.max(0, Math.min(1 - height, (o.y ?? 0) + (event.shiftKey ? 0 : dy)));
      state.doc.updateClip(canvasDrag.id, { overlay: { ...o, x, y, width, height } }, false);
    } else {
      const scale = event.shiftKey
        ? Math.max(0.05, Math.min(4, canvasDrag.transform.scale + dx * 2))
        : canvasDrag.transform.scale;
      state.doc.updateClip(canvasDrag.id, {
        transform: {
          ...canvasDrag.transform,
          x: Math.max(-2, Math.min(2, canvasDrag.transform.x + dx)),
          y: Math.max(-2, Math.min(2, canvasDrag.transform.y + dy)),
          scale,
        },
      }, false);
    }
  });

  els.preview.addEventListener('pointerup', () => endCanvasDrag(true));
  els.preview.addEventListener('pointercancel', () => endCanvasDrag(false));

  els.tlZoom.addEventListener('input', () => setZoom(Number(els.tlZoom.value)));

  for (const tab of [els.tabProject, els.tabLibrary]) {
    tab.addEventListener('click', () => setMediaTab(tab === els.tabLibrary ? 'library' : 'project'));
  }

  els.fileInput.addEventListener('change', async () => {
    const file = els.fileInput.files?.[0];
    if (!file) return;
    try {
      const json = JSON.parse(await file.text());
      await loadProject(json, file.name, { markSaved: true });
    } catch (error) {
      setStatus(`Not valid JSON: ${error.message}`, 'error');
    }
    els.fileInput.value = '';
  });

  const mediaInput = document.createElement('input');
  mediaInput.type = 'file';
  mediaInput.accept = 'video/*,image/*,audio/*';
  mediaInput.multiple = true;
  mediaInput.hidden = true;
  mediaInput.setAttribute('aria-label', 'Import video, photo or audio');
  document.body.append(mediaInput);
  mediaInput.addEventListener('change', async () => {
    const files = [...(mediaInput.files ?? [])];
    mediaInput.value = '';
    await importMedia(files);
  });
  state.mediaInput = mediaInput;

  const audioInput = document.createElement('input');
  audioInput.type = 'file';
  audioInput.accept = 'audio/*';
  audioInput.multiple = true;
  audioInput.hidden = true;
  audioInput.setAttribute('aria-label', 'Import audio');
  document.body.append(audioInput);
  audioInput.addEventListener('change', async () => {
    const files = [...(audioInput.files ?? [])];
    audioInput.value = '';
    await importMedia(files);
  });
  state.audioInput = audioInput;

  const relinkInput = document.createElement('input');
  relinkInput.type = 'file';
  relinkInput.accept = 'video/*,image/*,audio/*';
  relinkInput.hidden = true;
  relinkInput.setAttribute('aria-label', 'Relink media file');
  document.body.append(relinkInput);
  relinkInput.addEventListener('change', async () => {
    const [file] = [...(relinkInput.files ?? [])];
    const mediaId = state.pendingRelink;
    relinkInput.value = '';
    state.pendingRelink = null;
    if (mediaId && file) await relinkMedia(mediaId, file);
  });
  state.relinkInput = relinkInput;

  let dropDepth = 0;
  window.addEventListener('dragenter', (event) => {
    if (!event.dataTransfer?.types?.includes('Files')) return;
    dropDepth += 1;
    document.body.classList.add('is-dropping');
  });
  window.addEventListener('dragover', (event) => {
    if (!event.dataTransfer?.types?.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  });
  window.addEventListener('dragleave', () => {
    dropDepth = Math.max(0, dropDepth - 1);
    if (dropDepth === 0) document.body.classList.remove('is-dropping');
  });
  window.addEventListener('drop', async (event) => {
    if (!event.dataTransfer?.files?.length) return;
    event.preventDefault();
    dropDepth = 0;
    document.body.classList.remove('is-dropping');
    const files = [...event.dataTransfer.files];
    const project = files.find((file) => /\.json$/i.test(file.name));
    if (project && files.length === 1) {
      try {
        await loadProject(JSON.parse(await project.text()), project.name, { markSaved: true });
      } catch (error) {
        setStatus(`Not valid JSON: ${error.message}`, 'error');
      }
      return;
    }
    await importMedia(files);
  });

  const observer = new ResizeObserver(() => fitMonitor());
  observer.observe(els.stageEl);

  window.addEventListener('beforeunload', () => {
    state.audio.dispose();
    registry.dispose();
  });
}

/* -------------------------------------------------------------------------- */
/* boot                                                                       */
/* -------------------------------------------------------------------------- */

async function boot() {
  mountIcons();
  bindChrome();
  bindKeyboard();

  state.transport = createTransport({
    duration: 10000,
    onTick: (time, playing) => {
      state.time = time;
      state.playing = playing;
      state.quick?.setTime(time);
      paintFrame(time, playing);
      updateClock();
    },
    onEnded: () => {
      state.audio.stop();
      state.playing = false;
      updateClock();
    },
  });

  setStatus('Loading library…', 'busy');

  try {
    state.library = await loadLibrary();
  } catch (error) {
    setStatus(`Library failed to load: ${error.message}`, 'error');
    return;
  }

  state.doc = createDocument({ catalog: state.library.catalog, library: state.library });
  installAiBridge({ doc: state.doc, catalog: state.library.catalog, onImport: importMedia, onExport: runExport });

  state.shell = createShell({
    actions,
    onTool: handleTool,
    getState: () => ({
      canUndo: state.doc.canUndo,
      canRedo: state.doc.canRedo,
      hasSelection: Boolean(state.doc.selection),
    }),
  });

  state.mobile = initMobile({
    actions,
    onTool: handleTool,
    getState: () => ({ canUndo: state.doc.canUndo, canRedo: state.doc.canRedo }),
  });

  state.tour = initTour({
    onOpenSheet: (id) => state.mobile?.openSheet(id),
    onShortcuts: () => state.shell?.openShortcuts(),
  });

  state.quick = createQuickEdit({
    getDoc: () => state.doc,
    getLibrary: () => state.library,
    onMore: () => state.mobile?.openSheet('inspector'),
    onStatus: setStatus,
    isMobile: () => state.mobile?.isMobile() ?? false,
  });

  state.media = createMediaPanel({
    root: els.mediaBody,
    library: state.library,
    onSelectClip: (clipId) => {
      commitActiveField();
      state.doc.selectClip(clipId);
      // On narrow screens the bin covers the monitor; picking a clip should
      // reveal the edit, not leave the drawer sitting over it.
      if (window.matchMedia('(max-width: 980px)').matches) state.shell?.closeDrawers();
    },
    onSeek: seek,
    onApplyAsset: applyAsset,
    onAddText: addText,
    onImport: () => state.mediaInput?.click(),
    onAddMedia: (mediaId) => {
      const result = state.doc.addMediaClip(mediaId, state.time);
      setStatus(result.ok ? 'Media added at the playhead' : result.message, result.ok ? 'ok' : 'error');
      if (result.ok && window.matchMedia('(max-width: 980px)').matches) state.shell?.closeDrawers();
    },
    onRelink: (mediaId) => {
      state.pendingRelink = mediaId;
      state.relinkInput?.click();
    },
    registry,
  });

  registry.onPoster(() => {
    if (!state.doc?.model) return;
    state.media?.refresh({ project: state.doc.raw, model: state.doc.model, selection: state.doc.selection });
  });

  state.exportDialog = createExportDialog({ onExport: runExport });
  state.captionsDialog = createCaptionsDialog({
    onImport: (cues) => {
      const result = state.doc.addCaptions(cues);
      setStatus(result.ok ? `${result.created.length} captions added` : result.message, result.ok ? 'ok' : 'error');
      return result;
    },
  });

  state.dialog = createProjectDialog({
    root: els.projectDialog,
    library: state.library,
    onCreate: async (project) => {
      const created = await loadProject(project, `${project.id}.json`, { markSaved: false });
      setStatus(
        created ? `Created “${project.name}”` : 'The new project could not be loaded',
        created ? 'ok' : 'error',
      );
    },
  });

  state.doc.subscribe(renderAll);
  syncZoomControl();

  await loadExample('promo');

  // First visit on a desktop gets the five-step tour once the example is on
  // screen. On a phone the tour lives behind the Learn button and Help →
  // Tutorials instead, so it never covers the timeline while you edit.
  const wantsTour = state.tour?.shouldAutoStart() && !state.mobile?.isMobile();
  if (wantsTour) {
    window.setTimeout(() => state.tour.start(0), 900);
  }

}

boot();
