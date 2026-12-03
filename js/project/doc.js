/**
 * The editable project document: raw JSON, its compiled model, selection,
 * validation and undo history in one place. Every UI surface reads from here
 * and asks here to change something, so an edit can never leave the document
 * in a state the validator rejects.
 */

import { compileProject, sampleKeyframes, sourceOffsetAt } from '../timeline/model.js';
import { CANVAS_SIZES, FPS_VALUES, validateProject } from '../timeline/validate.js';

const clone = (value) => JSON.parse(JSON.stringify(value));
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const clampInt = (value, lo, hi) => Math.min(hi, Math.max(lo, Math.round(value)));

function findRawClip(project, clipId) {
  for (const track of project.tracks) {
    const clip = track.clips.find((item) => item.id === clipId);
    if (clip) return { clip, track };
  }
  return null;
}

function assertUnlocked(track) {
  if (track.locked) throw new Error(`Track "${track.name ?? track.id}" is locked`);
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

/** First gap at or after `at` that fits the whole clip, or null. */
function dropStart(clips, at, wanted, projectDuration) {
  const sorted = [...clips].sort((a, b) => a.start - b.start);
  let start = clampInt(at, 0, Math.max(0, projectDuration - wanted));
  for (let guard = 0; guard < 60; guard += 1) {
    const hit = sorted.find((clip) => start < clip.start + clip.duration && start + wanted > clip.start);
    if (!hit) break;
    start = hit.start + hit.duration;
  }
  return start + wanted > projectDuration ? null : start;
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

function uniqueMediaId(project, prefix) {
  const base = String(prefix).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'media';
  const taken = new Set((project.media ?? []).map((item) => item.id));
  let index = 1;
  while (taken.has(`${base}-${index}`)) index += 1;
  return `${base}-${index}`;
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
  let gestureBefore = null;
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

  function update(mutator, record = true) {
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
    if (after !== before && record) {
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
      if (Object.keys(CANVAS_SIZES).includes(patch.aspect)) project.canvas.aspect = patch.aspect;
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

  function updateClip(clipId, patch, record = true) {
    return update((project) => {
      const found = findRawClip(project, clipId);
      if (!found) throw new Error('That clip no longer exists');
      assertUnlocked(found.track);
      for (const [key, value] of Object.entries(patch)) {
        if (UNSAFE_KEYS.has(key)) throw new Error(`unsafe object key "${key}"`);
        if (value === undefined) delete found.clip[key];
        else found.clip[key] = clone(value);
      }
      normalizeClip(found.clip, project.duration);
    }, record);
  }

  /**
   * Move a clip to another track in one edit. Types must match (text to text,
   * sounds to sounds, video/image to video), and on a visual track the clip is
   * nudged right to the first gap that fits it whole.
   */
  function moveClipToTrack(clipId, trackId, at = 0) {
    return update((project) => {
      const found = findRawClip(project, clipId);
      if (!found) throw new Error('That clip no longer exists');
      const target = project.tracks.find((track) => track.id === trackId);
      if (!target) throw new Error('That track no longer exists');
      if (target.id === found.track.id) throw new Error('The clip is already on that track');
      assertUnlocked(found.track);
      assertUnlocked(target);

      const allowed = { video: ['video', 'image'], text: ['text'], audio: ['audio'] };
      if (!(allowed[target.type] ?? []).includes(found.clip.type)) {
        throw new Error(`A ${found.clip.type} clip can’t live on the “${target.name ?? target.id}” track`);
      }

      const wanted = found.clip.duration;
      const index = found.track.clips.indexOf(found.clip);
      found.track.clips.splice(index, 1);

      let start;
      if (target.type === 'audio') {
        start = clampInt(at, 0, Math.max(0, project.duration - wanted));
        if (start + wanted > project.duration) throw new Error(`No room on “${target.name ?? target.id}”`);
      } else {
        start = dropStart(target.clips, at, wanted, project.duration);
        if (start === null) throw new Error(`No room on “${target.name ?? target.id}” at that time`);
      }

      found.clip.start = start;
      target.clips.push(found.clip);
      normalizeClip(found.clip, project.duration);
    });
  }

  /** One undo entry for a drag: begin before moving, end after the last move. */
  function beginGesture() {
    gestureBefore = raw ? JSON.stringify(raw) : null;
  }

  function endGesture() {
    if (gestureBefore && raw && JSON.stringify(raw) !== gestureBefore) {
      undoStack.push(gestureBefore);
      if (undoStack.length > 80) undoStack.shift();
      redoStack.length = 0;
    }
    gestureBefore = null;
    notify();
  }

  function deleteClip(clipId) {
    const result = update((project) => {
      for (const track of project.tracks) {
        const index = track.clips.findIndex((clip) => clip.id === clipId);
        if (index >= 0) {
          assertUnlocked(track);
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
      assertUnlocked(found.track);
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
    if (found.track.locked) return { ok: false, message: 'Unlock the track before splitting' };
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
      // A trimmed or sped-up video must keep pointing at the same source frame.
      if (right.type === 'video') {
        right.trimStart = (clip.trimStart ?? 0) + Math.round(sourceOffsetAt(clip, cut - clip.start));
      }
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
    return { ...result, created };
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

  /* ------------------------------------------------------------------- media */

  /** Register imported media items. Existing ids are kept, never duplicated. */
  function addMedia(items) {
    return update((project) => {
      project.media ??= [];
      for (const item of items) {
        if (project.media.some((entry) => entry.id === item.id)) continue;
        if (project.media.length >= 200) throw new Error('A project holds at most 200 media files');
        const record = { id: item.id, kind: item.kind, src: item.src, name: item.name };
        if (Number.isInteger(item.duration) && item.duration > 0) record.duration = item.duration;
        if (Number.isInteger(item.width) && item.width > 0) record.width = item.width;
        if (Number.isInteger(item.height) && item.height > 0) record.height = item.height;
        project.media.push(record);
      }
    });
  }

  /** True when a media item exists in the document. */
  function hasMedia(mediaId) {
    return Boolean(raw?.media?.some((item) => item.id === mediaId));
  }

  /**
   * Put a media item on the timeline. Video and image clips land on a video
   * track, audio on the audio track, and the clip takes the source's own length
   * unless the sequence is shorter.
   */
  function addMediaClip(mediaId, atMs) {
    if (!raw) return { ok: false, message: 'No project loaded' };
    const item = (raw.media ?? []).find((entry) => entry.id === mediaId);
    if (!item) return { ok: false, message: 'That media item is not in this project' };

    let created = null;
    const result = update((project) => {
      const isAudio = item.kind === 'audio';
      let track = project.tracks.find((entry) => (isAudio ? entry.type === 'audio' : entry.type === 'video'));
      if (!track) {
        if (project.tracks.length >= 16) throw new Error('All 16 tracks are in use');
        const baseId = isAudio ? 'sound' : 'video';
        const id = project.tracks.some((entry) => entry.id === baseId) ? `${baseId}-2` : baseId;
        track = { id, type: isAudio ? 'audio' : 'video', name: isAudio ? 'Sound design' : 'Video', clips: [] };
        project.tracks.push(track);
      }

      const wanted = item.kind === 'image' ? 5000 : Math.max(500, item.duration ?? 5000);
      const duration = Math.min(wanted, project.duration);
      if (duration < 100) throw new Error('The sequence is too short for this clip');

      let slot = null;
      if (isAudio) {
        const start = clampInt(Math.min(Math.max(atMs, 0), project.duration - duration), 0, project.duration - duration);
        slot = { start, duration };
      } else {
        slot = placeClip(track, atMs, duration, project.duration);
      }
      if (!slot) throw new Error('No room on the timeline at the playhead');

      created = uniqueClipId(project, item.id);
      const clip = {
        id: created,
        type: item.kind,
        start: slot.start,
        duration: slot.duration,
        media: item.id,
      };
      if (item.kind === 'video') {
        clip.speed = 1;
        clip.fit = 'cover';
      } else if (item.kind === 'image') {
        clip.fit = 'cover';
      } else {
        clip.volume = 1;
      }
      normalizeClip(clip, project.duration);
      track.clips.push(clip);
    });

    if (result.ok) selectClip(created);
    return { ...result, created };
  }

  /* ----------------------------------------------------------------- motifs */

  /**
   * Freeze the frame under the playhead: split the video and hold that exact
   * source frame on the right-hand clip.
   */
  function freezeFrame(clipId, atMs) {
    const found = findClip(clipId);
    if (!found) return { ok: false, message: 'Select a video clip to freeze' };
    if (found.clip.type !== 'video') return { ok: false, message: 'Only a video clip can freeze a frame' };
    if (atMs <= found.clip.start + 50 || atMs >= found.clip.start + found.clip.duration - 50) {
      return { ok: false, message: 'Put the playhead inside the video first' };
    }
    const split = splitClip(clipId, atMs);
    if (!split.ok) return split;
    const patch = { freeze: true, speed: 1 };
    const result = updateClip(split.created, patch);
    return result.ok ? { ...result, created: split.created, message: 'Frame frozen' } : result;
  }

  function reverseClip(clipId) {
    const found = findClip(clipId);
    if (!found) return { ok: false, message: 'Select a video clip to reverse' };
    if (found.clip.type !== 'video') return { ok: false, message: 'Only a video clip can be reversed' };
    const next = !found.clip.reverse;
    return updateClip(clipId, { reverse: next, freeze: undefined });
  }

  /**
   * Give a video clip its own audio clip on the audio track, so the sound can be
   * trimmed, faded and keyframed separately from the picture.
   */
  function detachAudio(clipId) {
    const found = findClip(clipId);
    if (!found) return { ok: false, message: 'Select a video clip first' };
    if (found.clip.type !== 'video') return { ok: false, message: 'Only a video clip has audio to detach' };
    const source = (raw.media ?? []).find((item) => item.id === found.clip.media);
    if (!source) return { ok: false, message: 'That clip has no media to detach audio from' };

    const mediaId = uniqueMediaId(raw, `${found.clip.id}-audio`);
    const result = update((project) => {
      project.media ??= [];
      project.media.push({
        id: mediaId,
        kind: 'audio',
        src: source.src,
        name: `${source.name ?? source.id} · audio`,
        ...(source.duration ? { duration: source.duration } : {}),
      });
      let track = project.tracks.find((entry) => entry.type === 'audio');
      if (!track) {
        if (project.tracks.length >= 16) throw new Error('All 16 tracks are in use');
        track = { id: 'sound', type: 'audio', name: 'Sound design', clips: [] };
        project.tracks.push(track);
      }
      const target = findRawClip(project, clipId)?.clip;
      if (!target) throw new Error('That clip no longer exists');
      track.clips.push({
        id: uniqueClipId(project, 'audio'),
        type: 'audio',
        start: target.start,
        duration: target.duration,
        media: mediaId,
        volume: 1,
        ...(target.trimStart ? { trimStart: target.trimStart } : {}),
      });
      target.muted = true;
    });
    return result.ok ? { ...result, mediaId } : result;
  }

  /* -------------------------------------------------------------- keyframes */

  function upsertKeyframe(list, t, v, ease = 'easeInOut') {
    const next = (list ?? []).filter((keyframe) => keyframe.t !== t);
    next.push({ t, v, ease });
    next.sort((a, b) => a.t - b.t);
    return next;
  }

  /** Write a keyframe for one property at the playhead (clip-local time). */
  function setKeyframe(clipId, property, value, atMs) {
    const found = findClip(clipId);
    if (!found) return { ok: false, message: 'Select a clip first' };
    const local = clampInt(atMs - found.clip.start, 0, found.clip.duration);
    const keyframes = { ...(found.clip.keyframes ?? {}) };
    keyframes[property] = upsertKeyframe(keyframes[property], local, value);
    return updateClip(clipId, { keyframes });
  }

  function removeKeyframe(clipId, property, atMs) {
    const found = findClip(clipId);
    if (!found) return { ok: false, message: 'Select a clip first' };
    const local = clampInt(atMs - found.clip.start, 0, found.clip.duration);
    const keyframes = { ...(found.clip.keyframes ?? {}) };
    const list = (keyframes[property] ?? []).filter((keyframe) => Math.abs(keyframe.t - local) > 1);
    if (list.length) keyframes[property] = list;
    else delete keyframes[property];
    return updateClip(clipId, { keyframes: Object.keys(keyframes).length ? keyframes : undefined });
  }

  function clearKeyframes(clipId, property) {
    const found = findClip(clipId);
    if (!found) return { ok: false, message: 'Select a clip first' };
    if (!property) return updateClip(clipId, { keyframes: undefined });
    const keyframes = { ...(found.clip.keyframes ?? {}) };
    delete keyframes[property];
    return updateClip(clipId, { keyframes: Object.keys(keyframes).length ? keyframes : undefined });
  }

  /* --------------------------------------------------------------- captions */

  const CAPTION_STYLE = {
    font: 'sans',
    size: 0.042,
    weight: 700,
    color: '#FFFFFF',
    align: 'center',
    lineHeight: 1.08,
  };

  /**
   * Add timed captions (from an SRT or VTT file) as text clips on a dedicated
   * Captions track. Overlaps are pushed apart because a text track never stacks.
   */
  function addCaptions(cues) {
    if (!Array.isArray(cues) || !cues.length) return { ok: false, message: 'No captions found in that file' };
    const created = [];
    const sorted = [...cues].sort((a, b) => a.start - b.start);

    const result = update((project) => {
      let track = project.tracks.find((entry) => entry.id === 'captions');
      if (!track) {
        if (project.tracks.length >= 16) throw new Error('All 16 tracks are in use');
        track = { id: 'captions', type: 'text', name: 'Captions', clips: [] };
        project.tracks.push(track);
      }

      let cursor = 0;
      for (const cue of sorted) {
        const text = String(cue.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 500);
        if (!text) continue;
        let start = clampInt(Math.max(cue.start, cursor), 0, project.duration - 200);
        let end = clampInt(Math.min(cue.end, project.duration), start + 200, project.duration);
        if (end - start < 200) start = Math.max(0, end - 200);
        if (start >= project.duration - 200) break;

        const id = uniqueClipId(project, 'caption');
        track.clips.push({
          id,
          type: 'text',
          start,
          duration: end - start,
          text,
          style: { ...CAPTION_STYLE },
          box: { x: 0.5, y: 0.9, width: 0.82, valign: 'bottom' },
        });
        created.push(id);
        cursor = end + 20;
      }
      if (!created.length) throw new Error('Those captions fall outside the sequence');
    });

    if (result.ok && created.length) selectClip(created[0]);
    return { ...result, created };
  }

  function setTrackMuted(trackId) {
    return update((project) => {
      const track = project.tracks.find((item) => item.id === trackId);
      if (!track) throw new Error('That track no longer exists');
      track.muted = !track.muted;
    });
  }

  function setTrackFlag(trackId, key, value) {
    if (!['hidden', 'locked', 'solo'].includes(key)) return { ok: false, message: 'Unknown track flag' };
    return update((project) => {
      const track = project.tracks.find((item) => item.id === trackId);
      if (!track) throw new Error('That track no longer exists');
      if (value) track[key] = true;
      else delete track[key];
    });
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    load,
    markSaved,
    update,
    undo,
    redo,
    selectClip,
    setProjectSettings,
    updateClip,
    moveClipToTrack,
    deleteClip,
    duplicateClip,
    splitClip,
    addTextClip,
    addSoundClip,
    setAnimation,
    addMedia,
    hasMedia,
    addMediaClip,
    freezeFrame,
    reverseClip,
    detachAudio,
    setKeyframe,
    removeKeyframe,
    clearKeyframes,
    addCaptions,
    setTrackMuted,
    setTrackFlag,
    beginGesture,
    endGesture,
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
