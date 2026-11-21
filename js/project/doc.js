/**
 * The editable project document: raw JSON, its compiled model, selection,
 * validation and undo history in one place. Every UI surface reads from here
 * and asks here to change something, so an edit can never leave the document
 * in a state the validator rejects.
 */

import { compileProject, sampleKeyframes } from '../timeline/model.js';
import { FPS_VALUES, validateProject } from '../timeline/validate.js';

const clone = (value) => JSON.parse(JSON.stringify(value));
const clampInt = (value, lo, hi) => Math.min(hi, Math.max(lo, Math.round(value)));

function findRawClip(project, clipId) {
  for (const track of project.tracks) {
    const clip = track.clips.find((item) => item.id === clipId);
    if (clip) return { clip, track };
  }
  return null;
}

function normalizeClip(clip, projectDuration) {
  clip.start = clampInt(clip.start ?? 0, 0, 600000);
  clip.duration = clampInt(clip.duration ?? 1000, 50, 600000);
  if (clip.start > projectDuration - 50) clip.start = Math.max(0, projectDuration - 50);
  if (clip.start + clip.duration > projectDuration) {
    clip.duration = Math.max(50, projectDuration - clip.start);
  }

  for (const slot of ['animateIn', 'animateOut']) {
    const anim = clip[slot];
    if (!anim) continue;
    anim.duration = clampInt(Math.min(anim.duration ?? 500, clip.duration), 50, 3000);
  }
  if (clip.transitionIn) {
    clip.transitionIn.duration = clampInt(
      Math.min(clip.transitionIn.duration ?? 400, clip.duration),
      100,
      2000,
    );
  }
  if (clip.keyframes) {
    for (const [name, list] of Object.entries(clip.keyframes)) {
      const kept = list.filter((keyframe) => keyframe.t <= clip.duration);
      if (kept.length) clip.keyframes[name] = kept;
      else delete clip.keyframes[name];
    }
    if (Object.keys(clip.keyframes).length === 0) delete clip.keyframes;
  }
}

function trimProject(project) {
  for (const track of project.tracks) {
    track.clips = track.clips.filter((clip) => {
      if (clip.start >= project.duration || project.duration - clip.start < 50) return false;
      if (clip.start + clip.duration > project.duration) {
        clip.duration = project.duration - clip.start;
      }
      normalizeClip(clip, project.duration);
      return true;
    });
  }
}

function placeClip(track, at, wanted, projectDuration) {
  const clips = [...track.clips].sort((a, b) => a.start - b.start);
  let start = clampInt(at, 0, Math.max(0, projectDuration - 50));

  for (let guard = 0; guard < 60; guard += 1) {
    const hit = clips.find((clip) => start < clip.start + clip.duration && start + wanted > clip.start);
    if (!hit) break;
    start = hit.start + hit.duration;
  }

  if (start >= projectDuration - 50) return null;
  const next = clips.find((clip) => clip.start >= start);
  const maxEnd = next ? Math.min(projectDuration, next.start) : projectDuration;
  const end = Math.min(start + wanted, maxEnd);
  if (end - start < 400) return null;
  return { start, duration: end - start };
}

function uniqueClipId(project, prefix) {
  const base = String(prefix).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'clip';
  const taken = new Set(project.tracks.flatMap((track) => track.clips.map((clip) => clip.id)));
  let index = 1;
  while (taken.has(`${base}-${index}`)) index += 1;
  return `${base}-${index}`;
}

function firstError(result) {
  const error = result.errors[0];
  return error ? `${error.path || 'project'}: ${error.message}` : 'The edit would make the project invalid';
}

export function createDocument({ catalog, library }) {
  let raw = null;
  let model = null;
  let validation = { ok: false, errors: [{ path: '', message: 'No project loaded' }], warnings: [] };
  let source = '';
  let selectedClipId = null;
  let savedJson = '';
  const undoStack = [];
  const redoStack = [];
  const listeners = new Set();

  const notify = () => {
    for (const listener of listeners) listener();
  };

  function findClip(clipId) {
    return raw ? findRawClip(raw, clipId) : null;
  }

  function adopt(project) {
    model = compileProject(project, library.byId);
    raw = project;
    if (selectedClipId && !findClip(selectedClipId)) selectedClipId = null;
  }

  /* ---------------------------------------------------------------- load/save */

  function load(project, label = '', { markSaved = true } = {}) {
    const result = validateProject(project, catalog);
    if (!result.ok) {
      validation = result;
      source = label || source;
      notify();
      return result;
    }
    adopt(clone(project));
    validation = result;
    source = label;
    selectedClipId = null;
    undoStack.length = 0;
    redoStack.length = 0;
    savedJson = markSaved ? JSON.stringify(raw) : '';
    notify();
    return result;
  }

  function markSaved() {
    if (raw) savedJson = JSON.stringify(raw);
    notify();
  }

  /* ------------------------------------------------------------------ updates */

  function update(mutator) {
    if (!raw) return { ok: false, message: 'No project loaded' };

    const before = JSON.stringify(raw);
    const draft = clone(raw);
    try {
      mutator(draft);
    } catch (error) {
      return { ok: false, message: error.message };
    }

    const result = validateProject(draft, catalog);
    if (!result.ok) {
      return { ok: false, message: firstError(result), validation: result };
    }

    const after = JSON.stringify(draft);
    if (after !== before) {
      undoStack.push(before);
      if (undoStack.length > 80) undoStack.shift();
      redoStack.length = 0;
    }
    adopt(draft);
    validation = result;
    notify();
    return { ok: true };
  }

  function undo() {
    if (!undoStack.length) return false;
    const snapshot = undoStack.pop();
    redoStack.push(JSON.stringify(raw));
    adopt(JSON.parse(snapshot));
    validation = validateProject(raw, catalog);
    selectedClipId = null;
    notify();
    return true;
  }

  function redo() {
    if (!redoStack.length) return false;
    undoStack.push(JSON.stringify(raw));
    adopt(JSON.parse(redoStack.pop()));
    validation = validateProject(raw, catalog);
    selectedClipId = null;
    notify();
    return true;
  }

  function selectClip(clipId) {
    const next = clipId && findClip(clipId) ? clipId : null;
    if (next === selectedClipId) return;
    selectedClipId = next;
    notify();
  }

  /* ----------------------------------------------------------------- projects */

  function setProjectSettings(patch) {
    return update((project) => {
      if (patch.name !== undefined) {
        const name = String(patch.name).trim().slice(0, 120);
        if (name) project.name = name;
      }
      if (patch.aspect === '16:9' || patch.aspect === '9:16') project.canvas.aspect = patch.aspect;
      if (FPS_VALUES.includes(patch.fps)) project.canvas.fps = patch.fps;
      if (/^#[0-9a-fA-F]{6}$/.test(patch.background ?? '')) {
        project.canvas.background = String(patch.background).toUpperCase();
      }
      if (Number.isFinite(patch.duration)) {
        project.duration = clampInt(patch.duration, 500, 600000);
        trimProject(project);
      }
    });
  }

  /* -------------------------------------------------------------------- clips */

  function updateClip(clipId, patch) {
    return update((project) => {
      const found = findRawClip(project, clipId);
      if (!found) throw new Error('That clip no longer exists');
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined) delete found.clip[key];
        else found.clip[key] = clone(value);
      }
      normalizeClip(found.clip, project.duration);
    });
  }

  function deleteClip(clipId) {
    const result = update((project) => {
      for (const track of project.tracks) {
        const index = track.clips.findIndex((clip) => clip.id === clipId);
        if (index >= 0) {
          track.clips.splice(index, 1);
          return;
        }
      }
      throw new Error('That clip no longer exists');
    });
    if (result.ok) selectClip(null);
    return result;
  }

  function duplicateClip(clipId) {
    let created = null;
    const result = update((project) => {
      const found = findRawClip(project, clipId);
      if (!found) throw new Error('That clip no longer exists');
      const copy = clone(found.clip);
      created = uniqueClipId(project, `${found.clip.id}-copy`);
      copy.id = created;
      copy.start = found.track.type === 'audio'
        ? Math.min(found.clip.start + 120, project.duration - found.clip.duration)
        : found.clip.start + found.clip.duration;
      if (copy.start + copy.duration > project.duration) {
        throw new Error('Not enough room after this clip');
      }
      normalizeClip(copy, project.duration);
      found.track.clips.push(copy);
    });
    if (result.ok) selectClip(created);
    return result;
  }

  function splitClip(clipId, atMs) {
    const found = findClip(clipId);
    if (!found) return { ok: false, message: 'Select a clip to split' };
    const cut = clampInt(atMs, found.clip.start + 100, found.clip.start + found.clip.duration - 100);
    if (cut <= found.clip.start + 50 || cut >= found.clip.start + found.clip.duration - 50) {
      return { ok: false, message: 'Put the playhead inside the clip first' };
    }

    let created = null;
    const result = update((project) => {
      const target = findRawClip(project, clipId);
      const { clip, track } = target;
      const right = clone(clip);
      created = uniqueClipId(project, `${clip.id}-b`);
      right.id = created;
      right.start = cut;
      right.duration = clip.start + clip.duration - cut;
      delete right.transitionIn;
      delete right.animateIn;
      delete right.fadeIn;

      if (right.keyframes) {
        const offset = cut - clip.start;
        for (const [name, list] of Object.entries(right.keyframes)) {
          const value = sampleKeyframes(clip.keyframes[name], offset, list[0]?.v ?? 1);
          const shifted = list
            .filter((keyframe) => keyframe.t > offset)
            .map((keyframe) => ({ ...keyframe, t: keyframe.t - offset }));
          right.keyframes[name] = [{ t: 0, v: value }, ...shifted];
        }
      }

      clip.duration = cut - clip.start;
      delete clip.animateOut;
      delete clip.fadeOut;
      normalizeClip(clip, project.duration);
      normalizeClip(right, project.duration);
      track.clips.push(right);
    });

    if (result.ok) selectClip(created);
    return result;
  }

  function addTextClip(atMs) {
    if (!raw) return { ok: false, message: 'No project loaded' };
    const aspect = raw.canvas.aspect;
    let created = null;

    const result = update((project) => {
      const textTracks = project.tracks.filter((track) => track.type === 'text');
      let target = textTracks[0] ?? null;
      let slot = target ? placeClip(target, atMs, 3000, project.duration) : null;

      if (!slot) {
        for (const track of textTracks.slice(1)) {
          slot = placeClip(track, atMs, 3000, project.duration);
          if (slot) {
            target = track;
            break;
          }
        }
      }

      if (!slot) {
        if (project.tracks.length >= 16) throw new Error('All 16 tracks are in use');
        const index = textTracks.length + 1;
        target = { id: `text-${index}`, type: 'text', name: `Text ${index}`, clips: [] };
        project.tracks.push(target);
        const start = Math.min(clampInt(atMs, 0, project.duration - 50), Math.max(0, project.duration - 500));
        slot = { start, duration: Math.max(50, Math.min(3000, project.duration - start)) };
      }

      created = uniqueClipId(project, 'title');
      const clip = {
        id: created,
        type: 'text',
        start: slot.start,
        duration: slot.duration,
        text: 'NEW TITLE',
        style: {
          font: 'condensed',
          size: aspect === '9:16' ? 0.1 : 0.13,
          weight: 800,
          color: '#F5F2EA',
          align: 'center',
          lineHeight: 1.02,
        },
        box: { x: 0.5, y: 0.5, width: 0.82, valign: 'middle' },
        animateIn: { asset: 'text/pop-in', duration: Math.min(480, slot.duration) },
      };
      normalizeClip(clip, project.duration);
      target.clips.push(clip);
    });

    if (result.ok) selectClip(created);
    return result;
  }

  function addSoundClip(assetId, atMs) {
    const asset = library.byId.get(assetId);
    if (!asset) return { ok: false, message: `Unknown sound "${assetId}"` };
    const declared = asset.indexEntry?.duration?.default ?? asset.duration?.default ?? 900;
    let created = null;

    const result = update((project) => {
      let track = project.tracks.find((item) => item.type === 'audio');
      if (!track) {
        track = { id: 'sound', type: 'audio', name: 'Sound design', clips: [] };
        project.tracks.push(track);
      }
      const duration = clampInt(Math.min(declared, project.duration), 50, project.duration);
      const start = clampInt(Math.min(atMs, project.duration - duration), 0, project.duration - duration);
      created = uniqueClipId(project, assetId.split('/').pop());
      track.clips.push({
        id: created,
        type: 'audio',
        start,
        duration,
        sound: { asset: assetId, params: {} },
        volume: 0.6,
      });
    });

    if (result.ok) selectClip(created);
    return result;
  }

  function setAnimation(clipId, slot, assetId, duration) {
    const found = findClip(clipId);
    if (!found) return { ok: false, message: 'Select a text clip first' };
    if (!assetId) return updateClip(clipId, { [slot]: undefined });
    const previous = found.clip[slot];
    const clipDuration = found.clip.duration;
    const fallback = slot === 'transitionIn' ? 400 : 500;
    const next = {
      asset: assetId,
      duration: clampInt(Math.min(duration ?? previous?.duration ?? fallback, clipDuration), slot === 'transitionIn' ? 100 : 50, slot === 'transitionIn' ? 2000 : 3000),
      params: previous?.asset === assetId ? previous.params : {},
    };
    return updateClip(clipId, { [slot]: next });
  }

  function setTrackMuted(trackId) {
    return update((project) => {
      const track = project.tracks.find((item) => item.id === trackId);
      if (!track) throw new Error('That track no longer exists');
      track.muted = !track.muted;
    });
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    load,
    markSaved,
    undo,
    redo,
    selectClip,
    setProjectSettings,
    updateClip,
    deleteClip,
    duplicateClip,
    splitClip,
    addTextClip,
    addSoundClip,
    setAnimation,
    setTrackMuted,
    get raw() {
      return raw;
    },
    get model() {
      return model;
    },
    get validation() {
      return validation;
    },
    get source() {
      return source;
    },
    get selection() {
      const found = selectedClipId ? findClip(selectedClipId) : null;
      return found ? { clip: found.clip, track: found.track } : null;
    },
    get dirty() {
      return Boolean(raw) && JSON.stringify(raw) !== savedJson;
    },
    get canUndo() {
      return undoStack.length > 0;
    },
    get canRedo() {
      return redoStack.length > 0;
    },
    get clipCount() {
      return raw ? raw.tracks.reduce((sum, track) => sum + track.clips.length, 0) : 0;
    },
  };
}
