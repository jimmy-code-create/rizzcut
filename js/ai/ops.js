/**
 * The operation layer: a single, declarative list of edits an agent can apply
 * to a timeline, plus the code that executes it.
 *
 * The point is coverage. Anything a person can do in the inspector or by
 * dragging a clip is expressible here, because every operation writes the same
 * JSON the validator already judges. An agent never touches the DOM, never
 * sees a canvas and never gets a special "AI mode" that drifts from the real
 * editor: it writes operations, they become a project, the project is checked
 * against the same contract the exporter uses.
 *
 *   applyOperations(project, [{ op: 'addCaption', ... }], { catalog })
 *
 * Every operation is checked immediately after it runs, so a bad edit is
 * reported with the operation's index instead of surfacing as one confusing
 * validation error at the end.
 */

import {
  ASPECT_VALUES,
  BLEND_VALUES,
  EASE_VALUES,
  FLIP_VALUES,
  FPS_VALUES,
  GRADE_KEYS,
  KEYFRAME_PROPS,
  MASK_SHAPES,
  TRACK_TYPES,
  formatValidation,
  validateProject,
} from '../timeline/validate.js';
import { EFFECT_TYPES, MAX_EFFECTS, effectDefaults } from '../render/effect-catalog.js';
import { LOOK_IDS, lookPatch } from '../render/looks.js';
import { MOTION_IDS, motionKeyframes } from '../render/motion.js';

const clone = (value) => JSON.parse(JSON.stringify(value));
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const assertSafeKey = (key) => {
  if (UNSAFE_KEYS.has(key)) throw new Error(`unsafe object key "${key}"`);
};
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);

/* -------------------------------------------------------------------------- */
/* metadata                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * The machine-readable catalogue. `tools/mcp.mjs` publishes it as a tool
 * description and `docs/AI.md` is written from it, so the docs cannot drift
 * from the handlers.
 */
export const OPERATIONS = [
  { name: 'newProject', summary: 'Replace the document with an empty project.', params: { name: 'string', aspect: `one of ${ASPECT_VALUES.join(', ')}`, fps: `one of ${FPS_VALUES.join(', ')}`, background: '#RRGGBB', duration: 'ms, 500-600000' } },
  { name: 'setProject', summary: 'Change name, description, duration, aspect, fps or background (normalized layout survives an aspect change).', params: { name: 'string', description: 'string', duration: 'ms', aspect: 'string', fps: 'number', background: '#RRGGBB' } },
  { name: 'fitDuration', summary: 'Extend or shrink the project to the last clip end.', params: {} },
  { name: 'addMedia', summary: 'Register a source file (path, https URL or local://name) as a media item.', params: { kind: 'video | image | audio', src: 'string', name: 'string', id: 'string', duration: 'ms', width: 'px', height: 'px' } },
  { name: 'removeMedia', summary: 'Drop a media item that no clip uses.', params: { media: 'media id' } },
  { name: 'addTrack', summary: 'Add a track, appended on top by default (index 0 paints first, at the bottom).', params: { type: 'video | text | audio', id: 'string', name: 'string', at: 'index, default: on top' } },
  { name: 'orderTracks', summary: 'Set the paint order. Later tracks draw over earlier ones; audio is never painted.', params: { order: 'array of every track id, bottom first' } },
  { name: 'setTrack', summary: 'Rename, mute, hide, lock or solo a track, or set its volume.', params: { track: 'track id', name: 'string', muted: 'boolean', hidden: 'boolean', locked: 'boolean', solo: 'boolean', volume: '0-2' } },
  { name: 'removeTrack', summary: 'Remove a track (must be empty unless force is true).', params: { track: 'track id', force: 'boolean' } },
  { name: 'addClip', summary: 'Add a text, video, image or audio clip. Type is inferred from the track and media; sensible text styling is applied when omitted. Pass transition:{asset, duration} to open on a transition that overlaps the previous clip.', params: { track: 'track id or type', at: 'ms or "end"', duration: 'ms', text: 'string', media: 'media id', sound: '{asset, params}', style: 'object', box: 'object', fit: 'cover | contain | stretch | blur', transition: '{asset, duration, params}' } },
  { name: 'updateClip', summary: 'Deep-merge any clip field: transform, style (including stroke/shadow/plate), opacity, fit, speed, crop, flip, grade, curves, wheels, hsl, effects, overlay, denoise, eq, mask, key, blend, transition, animation. null deletes a field.', params: { clipId: 'string', patch: 'object' } },
  { name: 'setGrade', summary: `Replace the colour grade (${GRADE_KEYS.join(', ')}). null clears it.`, params: { clipId: 'string', grade: 'object | null' } },
  { name: 'setEffects', summary: `Replace the ordered effect stack (max ${MAX_EFFECTS}). null clears it. Unknown types and out-of-range parameters are rejected.`, params: { clipId: 'string', effects: `array of {type: ${EFFECT_TYPES.slice(0, 6).join(' | ')} | …}` } },
  { name: 'addEffect', summary: 'Append one effect to the stack; omitted parameters take their defaults.', params: { clipId: 'string', type: EFFECT_TYPES.join(' | '), params: 'object' } },
  { name: 'removeEffect', summary: 'Remove the effect at an index (0 is the first pass).', params: { clipId: 'string', index: 'integer' } },
  { name: 'setCurves', summary: 'Tone curves per channel: master, r, g, b as [[x, y], …] points in 0..1. null clears them.', params: { clipId: 'string', curves: 'object | null' } },
  { name: 'setWheels', summary: 'Lift/gamma/gain wheels: shadows, midtones, highlights as {x, y, l} (−1..1, luma −0.5..0.5). null clears them.', params: { clipId: 'string', wheels: 'object | null' } },
  { name: 'setHsl', summary: 'Per-band HSL: reds, yellows, greens, cyans, blues, magentas as {h, s, l}. null clears them.', params: { clipId: 'string', hsl: 'object | null' } },
  { name: 'applyLook', summary: `Apply a named filter look, writing concrete grade/curve/wheel/effect values (${LOOK_IDS.join(', ')}). "original" clears the colour treatment.`, params: { clipId: 'string', look: LOOK_IDS.join(' | ') } },
  { name: 'motionPreset', summary: `Write a motion-graphics preset as keyframes (${MOTION_IDS.join(', ')}).`, params: { clipId: 'string', preset: MOTION_IDS.join(' | ') } },
  { name: 'removeClip', summary: 'Delete a clip.', params: { clipId: 'string' } },
  { name: 'moveClip', summary: 'Move a clip to a new start time and optionally another track of the same type.', params: { clipId: 'string', start: 'ms', track: 'track id' } },
  { name: 'trimClip', summary: 'Trim one or both edges; the source offset follows automatically for media clips.', params: { clipId: 'string', start: 'ms', end: 'ms', duration: 'ms', trimStart: 'ms' } },
  { name: 'splitClip', summary: 'Split at a time; returns the two clip ids.', params: { clipId: 'string', at: 'ms' } },
  { name: 'duplicateClip', summary: 'Copy a clip, by default right after itself.', params: { clipId: 'string', at: 'ms' } },
  { name: 'freezeClip', summary: 'Hold the frame at trimStart (optionally split first, then freeze the tail).', params: { clipId: 'string', at: 'ms' } },
  { name: 'reverseClip', summary: 'Play a video clip backwards from the end of its trimmed range.', params: { clipId: 'string' } },
  { name: 'setSpeed', summary: 'Constant playback speed, 0.25-4. Use setKeyframes on "speed" for a ramp.', params: { clipId: 'string', speed: 'number' } },
  { name: 'detachAudio', summary: 'Copy a video clip’s source into a new audio track and place a matching audio clip.', params: { clipId: 'string' } },
  { name: 'setKeyframes', summary: `Animate ${KEYFRAME_PROPS.join(', ')} with points [{t, v, ease?}].`, params: { clipId: 'string', property: 'string', points: 'array', mode: 'replace | append' } },
  { name: 'removeKeyframe', summary: 'Delete the keyframe closest to a time.', params: { clipId: 'string', property: 'string', t: 'ms' } },
  { name: 'clearKeyframes', summary: 'Remove every keyframe on a property, or on the whole clip.', params: { clipId: 'string', property: 'string (optional)' } },
  { name: 'setTransition', summary: 'Set transitionIn with a library asset.', params: { clipId: 'string', asset: 'library id', duration: 'ms', params: 'object' } },
  { name: 'setAnimation', summary: 'Set animateIn or animateOut on a text clip.', params: { clipId: 'string', phase: 'in | out', asset: 'library id', duration: 'ms', params: 'object' } },
  { name: 'addCaptions', summary: 'Add cues [{start, end, text}] as text clips on a Captions track, created if needed.', params: { cues: 'array', track: 'track id', style: 'object' } },
];

export const OP_NAMES = OPERATIONS.map((entry) => entry.name);

/* -------------------------------------------------------------------------- */
/* helpers                                                                    */
/* -------------------------------------------------------------------------- */

function slug(value, fallback = 'clip') {
  const text = String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return text || fallback;
}

function uniqueId(project, base) {
  const taken = new Set();
  for (const media of project.media ?? []) taken.add(media.id);
  for (const track of project.tracks ?? []) {
    taken.add(track.id);
    for (const clip of track.clips ?? []) taken.add(clip.id);
  }
  const root = slug(base);
  if (!taken.has(root)) return root;
  let n = 2;
  while (taken.has(`${root}-${n}`)) n += 1;
  return `${root}-${n}`;
}

function findTrack(project, ref) {
  if (ref === undefined || ref === null) throw new Error('needs a track id or type');
  const byId = project.tracks.find((track) => track.id === ref);
  if (byId) return byId;
  const byType = project.tracks.find((track) => track.type === ref);
  if (byType) return byType;
  throw new Error(`no track "${ref}" (tracks: ${project.tracks.map((track) => `${track.id}:${track.type}`).join(', ')})`);
}

function findClip(project, clipId) {
  if (!clipId) throw new Error('needs a clipId');
  for (const track of project.tracks) {
    const index = track.clips.findIndex((clip) => clip.id === clipId);
    if (index >= 0) return { track, clip: track.clips[index], index };
  }
  throw new Error(`no clip "${clipId}"`);
}

function overlaps(track, start, duration, ignoreId = null) {
  return track.clips.find(
    (clip) => clip.id !== ignoreId && start < clip.start + clip.duration && clip.start < start + duration,
  );
}

function requireFree(track, start, duration, ignoreId = null) {
  if (track.type === 'audio') return; // sounds layer freely, matching the validator
  const clash = overlaps(track, start, duration, ignoreId);
  if (clash) {
    const ranges = [...track.clips]
      .sort((a, b) => a.start - b.start)
      .map((clip) => `${clip.start}-${clip.start + clip.duration}`)
      .join(', ');
    throw new Error(
      `track "${track.id}" is busy at ${start}-${start + duration} ms (clip "${clash.id}"); occupied: ${ranges}. Use at:"end", another track, or move the clip.`,
    );
  }
}

function resolveAt(track, ref, duration) {
  if (ref === 'end') {
    return track.clips.reduce((max, clip) => Math.max(max, clip.start + clip.duration), 0);
  }
  if (ref === undefined || ref === null) return 0;
  if (!Number.isInteger(ref) || ref < 0) throw new Error('at must be a non-negative integer in ms, or "end"');
  if (!Number.isInteger(duration) || duration < 50) throw new Error('duration must be an integer of at least 50 ms');
  return ref;
}

function requireNumber(value, name, lo, hi) {
  if (!isNumber(value) || value < lo || value > hi) throw new Error(`${name} must be a number between ${lo} and ${hi}`);
  return value;
}

function round(value) {
  return Math.max(0, Math.round(value));
}

/** Deep merge where null deletes a key and arrays replace wholesale. */
function merge(target, patch) {
  for (const [key, value] of Object.entries(patch)) {
    assertSafeKey(key);
    if (value === null) {
      delete target[key];
    } else if (isObject(value) && isObject(target[key])) {
      merge(target[key], value);
    } else if (isObject(value)) {
      target[key] = clone(value);
    } else {
      target[key] = value;
    }
  }
  return target;
}

const TEXT_KEYS = ['text', 'style', 'box', 'animateIn', 'animateOut'];
const VIDEO_KEYS = ['media', 'fit', 'trimStart', 'speed', 'loop', 'muted', 'freeze', 'reverse'];
const IMAGE_KEYS = ['media', 'fit'];
const AUDIO_KEYS = ['media', 'sound', 'volume', 'fadeIn', 'fadeOut', 'trimStart', 'muted', 'denoise', 'eq'];
const COMMON_KEYS = ['opacity', 'transform', 'keyframes', 'transitionIn', 'crop', 'flip', 'grade', 'mask', 'key', 'blend', 'overlay'];

const DEFAULT_TEXT_STYLE = { font: 'sans', size: 0.12, weight: 700, color: '#FFFFFF', align: 'center', lineHeight: 1.15 };
const DEFAULT_CAPTION_STYLE = { font: 'sans', size: 0.05, weight: 600, color: '#FFFFFF', align: 'center', lineHeight: 1.2 };

function clipTypeFor(track, op, project) {
  if (op.type) return op.type;
  if (track.type === 'text') return 'text';
  if (track.type === 'audio') return 'audio';
  if (op.media) {
    const media = (project.media ?? []).find((item) => item.id === op.media);
    if (media?.kind === 'image') return 'image';
    if (media?.kind === 'audio') return 'audio';
  }
  return 'video';
}

function pick(source, keys, extra = []) {
  const out = {};
  for (const key of [...keys, ...extra]) {
    if (source[key] !== undefined) out[key] = source[key];
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* handlers                                                                   */
/* -------------------------------------------------------------------------- */

const HANDLERS = {
  newProject(project, op) {
    const name = String(op.name ?? 'Untitled project').trim().slice(0, 120) || 'Untitled project';
    const aspect = op.aspect ?? '16:9';
    const fps = op.fps ?? 30;
    if (!ASPECT_VALUES.includes(aspect)) throw new Error(`aspect must be one of ${ASPECT_VALUES.join(', ')}`);
    if (!FPS_VALUES.includes(fps)) throw new Error(`fps must be one of ${FPS_VALUES.join(', ')}`);
    for (const key of Object.keys(project)) delete project[key];
    Object.assign(project, {
      schemaVersion: 1,
      id: slug(name, 'project'),
      name,
      description: op.description ?? '',
      canvas: { aspect, fps, background: op.background ?? '#060A13' },
      duration: Math.round(requireNumber(op.duration ?? 10000, 'duration', 500, 600000)),
      media: [],
      tracks: [{ id: 'video', type: 'video', name: 'Video', clips: [] }],
    });
    if (!op.description) delete project.description;
  },

  setProject(project, op) {
    if (op.name !== undefined) project.name = String(op.name).trim().slice(0, 120);
    if (op.description !== undefined) project.description = String(op.description).slice(0, 500);
    if (op.duration !== undefined) project.duration = Math.round(requireNumber(op.duration, 'duration', 500, 600000));
    if (op.aspect !== undefined) {
      if (!ASPECT_VALUES.includes(op.aspect)) throw new Error(`aspect must be one of ${ASPECT_VALUES.join(', ')}`);
      project.canvas.aspect = op.aspect;
    }
    if (op.fps !== undefined) {
      if (!FPS_VALUES.includes(op.fps)) throw new Error(`fps must be one of ${FPS_VALUES.join(', ')}`);
      project.canvas.fps = op.fps;
    }
    if (op.background !== undefined) project.canvas.background = String(op.background).toUpperCase();
  },

  fitDuration(project) {
    const end = project.tracks.reduce(
      (max, track) => track.clips.reduce((m, clip) => Math.max(m, clip.start + clip.duration), max),
      0,
    );
    project.duration = Math.max(500, Math.ceil(end / 100) * 100);
  },

  addMedia(project, op, ctx) {
    const kind = op.kind;
    if (!['video', 'image', 'audio'].includes(kind)) throw new Error('kind must be video, image or audio');
    if (typeof op.src !== 'string' || !op.src) throw new Error('src must be a non-empty string');
    project.media ??= [];
    const existing = project.media.find((item) => item.src === op.src && item.kind === kind);
    if (existing) {
      ctx.created.push(existing.id);
      return;
    }
    const id = op.id ? String(op.id) : uniqueId(project, op.name ?? op.src.split('/').pop()?.replace(/\.[^.]+$/, '') ?? kind);
    if (project.media.some((item) => item.id === id)) throw new Error(`media id "${id}" already exists`);
    const item = { id, kind, src: op.src };
    if (op.name) item.name = String(op.name).slice(0, 80);
    for (const key of ['duration', 'width', 'height']) {
      if (op[key] !== undefined) item[key] = Math.round(requireNumber(op[key], key, 0, 1e7));
    }
    project.media.push(item);
    ctx.created.push(id);
  },

  removeMedia(project, op) {
    const index = (project.media ?? []).findIndex((item) => item.id === op.media);
    if (index < 0) throw new Error(`no media "${op.media}"`);
    for (const track of project.tracks) {
      for (const clip of track.clips) {
        if (clip.media === op.media) throw new Error(`media "${op.media}" is used by clip "${clip.id}"`);
      }
    }
    project.media.splice(index, 1);
  },

  addTrack(project, op) {
    const type = op.type;
    if (!TRACK_TYPES.includes(type)) throw new Error(`type must be ${TRACK_TYPES.join(', ')}`);
    const id = op.id ? String(op.id) : uniqueId(project, type);
    const track = { id, type, name: op.name ?? `${type[0].toUpperCase()}${type.slice(1)}`, clips: [] };
    const at = op.at === undefined ? project.tracks.length : Math.max(0, Math.min(project.tracks.length, op.at));
    project.tracks.splice(at, 0, track);
    return track;
  },

  orderTracks(project, op) {
    if (!Array.isArray(op.order)) throw new Error('order must be an array of track ids');
    const ids = op.order.map(String);
    if (ids.length !== project.tracks.length) {
      throw new Error(`order must list all ${project.tracks.length} tracks`);
    }
    const byId = new Map(project.tracks.map((track) => [track.id, track]));
    if (new Set(ids).size !== ids.length) throw new Error('order contains a duplicate id');
    project.tracks = ids.map((id) => {
      const track = byId.get(id);
      if (!track) throw new Error(`no track "${id}" (tracks: ${[...byId.keys()].join(', ')})`);
      return track;
    });
  },

  setTrack(project, op) {
    const track = findTrack(project, op.track);
    if (op.name !== undefined) track.name = String(op.name).slice(0, 80);
    if (op.muted !== undefined) track.muted = Boolean(op.muted);
    for (const key of ['hidden', 'locked', 'solo']) {
      if (op[key] !== undefined) {
        if (op[key]) track[key] = true;
        else delete track[key];
      }
    }
    if (op.volume !== undefined) track.volume = requireNumber(op.volume, 'volume', 0, 2);
  },

  removeTrack(project, op) {
    const track = findTrack(project, op.track);
    if (track.clips.length && !op.force) throw new Error(`track "${track.id}" still has ${track.clips.length} clip(s); pass force:true`);
    if (project.tracks.length === 1) throw new Error('a project needs at least one track');
    project.tracks.splice(project.tracks.indexOf(track), 1);
  },

  addClip(project, op, ctx) {
    const track = findTrack(project, op.track);
    const type = clipTypeFor(track, op, project);
    const duration = op.duration === undefined ? 2000 : Math.round(op.duration);
    if (!Number.isInteger(duration) || duration < 50) throw new Error('duration must be an integer of at least 50 ms');
    const start = resolveAt(track, op.at, duration);
    // A clip can be added already overlapping its predecessor when it also
    // brings the transition that covers the overlap. That is the only way the
    // operation layer could author the transitions the hand-written examples
    // use, and it keeps `addClip` + `setTransition` in one atomic step.
    const transitionSpec = isObject(op.transition) ? op.transition : null;
    let transitionDuration = 0;
    if (transitionSpec) {
      if (!transitionSpec.asset) throw new Error('transition needs an asset id');
      transitionDuration = Math.round(requireNumber(transitionSpec.duration ?? 400, 'transition duration', 100, 2000));
      const previous = track.clips
        .filter((item) => item.start < start)
        .sort((a, b) => b.start - a.start)[0];
      const overlap = previous ? previous.start + previous.duration - start : 0;
      if (!previous || overlap <= 0) {
        throw new Error('a transition needs a previous clip on the same track to overlap');
      }
      if (overlap > transitionDuration) {
        throw new Error(`the overlap (${overlap} ms) is longer than the transition (${transitionDuration} ms)`);
      }
    } else {
      requireFree(track, start, duration);
    }

    const clip = { id: op.id ? String(op.id) : uniqueId(project, type === 'text' ? (op.name ?? 'title') : type), type, start, duration };
    if (transitionSpec) {
      clip.transitionIn = {
        asset: String(transitionSpec.asset),
        duration: transitionDuration,
        ...(transitionSpec.params ? { params: clone(transitionSpec.params) } : {}),
      };
    }

    if (type === 'text') {
      if (typeof op.text !== 'string' || !op.text) throw new Error('a text clip needs "text"');
      if (track.type !== 'text') throw new Error('text clips live on a text track');
      clip.text = op.text.slice(0, 500);
      clip.style = { ...DEFAULT_TEXT_STYLE, ...(op.style ?? {}) };
      clip.box = { x: 0.5, y: 0.5, width: 0.86, valign: 'middle', ...(op.box ?? {}) };
    } else if (type === 'audio') {
      if (track.type !== 'audio') throw new Error('audio clips live on an audio track');
      if (!op.media && !op.sound) throw new Error('an audio clip needs "media" or "sound"');
      if (op.media && op.sound) throw new Error('an audio clip takes "media" or "sound", not both');
      Object.assign(clip, pick(op, AUDIO_KEYS));
    } else {
      if (track.type !== 'video') throw new Error(`${type} clips live on a video track`);
      if (!op.media) throw new Error(`a ${type} clip needs a media id`);
      Object.assign(clip, pick(op, type === 'video' ? VIDEO_KEYS : IMAGE_KEYS));
    }

    Object.assign(clip, pick(op, COMMON_KEYS));
    track.clips.push(clip);
    track.clips.sort((a, b) => a.start - b.start);
    ctx.created.push(clip.id);
    return clip;
  },

  updateClip(project, op) {
    const { clip } = findClip(project, op.clipId);
    if (!isObject(op.patch)) throw new Error('patch must be an object');
    if (op.patch.id !== undefined || op.patch.type !== undefined) throw new Error('id and type cannot be patched');
    merge(clip, clone(op.patch));
    const track = project.tracks.find((item) => item.clips.includes(clip));
    const timingChanged = op.patch.start !== undefined || op.patch.duration !== undefined;
    if (timingChanged && Number.isInteger(clip.start) && Number.isInteger(clip.duration)) {
      requireFree(track, clip.start, clip.duration, clip.id);
    }
  },

  removeClip(project, op) {
    const { track, index } = findClip(project, op.clipId);
    track.clips.splice(index, 1);
  },

  moveClip(project, op) {
    const { track, clip } = findClip(project, op.clipId);
    const target = op.track === undefined ? track : findTrack(project, op.track);
    if (target.type !== track.type) throw new Error(`"${clip.id}" lives on a ${track.type} track and cannot move to a ${target.type} track`);
    const start = op.start === undefined ? clip.start : op.start;
    if (!Number.isInteger(start) || start < 0) throw new Error('start must be a non-negative integer in ms');
    requireFree(target, start, clip.duration, clip.id);
    if (target !== track) {
      track.clips.splice(track.clips.indexOf(clip), 1);
      target.clips.push(clip);
    }
    clip.start = start;
    target.clips.sort((a, b) => a.start - b.start);
  },

  trimClip(project, op) {
    const { track, clip } = findClip(project, op.clipId);
    const oldStart = clip.start;
    const oldEnd = clip.start + clip.duration;
    let start = op.start === undefined ? oldStart : op.start;
    let end = op.end === undefined ? oldEnd : op.end;
    if (op.duration !== undefined) end = start + op.duration;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0) throw new Error('start and end must be non-negative integers');
    if (end - start < 50) throw new Error('a clip needs at least 50 ms');
    requireFree(track, start, end - start, clip.id);

    const delta = start - oldStart;
    const speed = isNumber(clip.speed) ? clip.speed : 1;
    if (op.trimStart !== undefined) {
      clip.trimStart = Math.max(0, Math.round(op.trimStart));
    } else if (delta !== 0 && clip.media && ['video', 'audio'].includes(clip.type)) {
      clip.trimStart = Math.max(0, Math.round((clip.trimStart ?? 0) + delta * speed));
    }
    clip.start = start;
    clip.duration = end - start;

    // Keyframe times are relative to the clip, so trimming the left edge shifts
    // them; trimming the right edge drops anything now past the end. Without
    // this a trim would leave keyframes outside the clip and fail validation.
    if (isObject(clip.keyframes)) {
      for (const [name, points] of Object.entries(clip.keyframes)) {
        const kept = points
          .map((point) => ({ ...point, t: Math.round(point.t - delta) }))
          .filter((point) => point.t >= 0 && point.t <= clip.duration);
        if (kept.length) clip.keyframes[name] = kept;
        else delete clip.keyframes[name];
      }
      if (!Object.keys(clip.keyframes).length) delete clip.keyframes;
    }
    track.clips.sort((a, b) => a.start - b.start);
  },

  splitClip(project, op, ctx) {
    const { track, clip } = findClip(project, op.clipId);
    const at = op.at;
    if (!Number.isInteger(at)) throw new Error('at must be an integer in ms');
    if (at <= clip.start || at >= clip.start + clip.duration) {
      throw new Error(`at must fall inside the clip (${clip.start}-${clip.start + clip.duration} ms)`);
    }
    if (at - clip.start < 50 || clip.start + clip.duration - at < 50) throw new Error('both halves need at least 50 ms');
    const tail = clone(clip);
    tail.id = uniqueId(project, `${clip.id}-b`);
    tail.start = at;
    tail.duration = clip.start + clip.duration - at;
    if (clip.media && ['video', 'audio'].includes(clip.type)) {
      const speed = isNumber(clip.speed) ? clip.speed : 1;
      tail.trimStart = Math.max(0, Math.round((clip.trimStart ?? 0) + (at - clip.start) * speed));
    }
    if (isObject(clip.keyframes)) {
      const cut = at - clip.start;
      const head = {};
      const rest = {};
      for (const [name, points] of Object.entries(clip.keyframes)) {
        const kept = points.filter((point) => point.t <= cut).map((point) => ({ ...point }));
        const moved = points.filter((point) => point.t >= cut).map((point) => ({ ...point, t: point.t - cut }));
        if (kept.length) head[name] = kept;
        if (moved.length) rest[name] = moved;
      }
      if (Object.keys(head).length) clip.keyframes = head;
      else delete clip.keyframes;
      if (Object.keys(rest).length) tail.keyframes = rest;
      else delete tail.keyframes;
    }
    clip.duration = at - clip.start;
    track.clips.push(tail);
    track.clips.sort((a, b) => a.start - b.start);
    ctx.created.push(tail.id);
  },

  duplicateClip(project, op, ctx) {
    const { track, clip } = findClip(project, op.clipId);
    const copy = clone(clip);
    copy.id = uniqueId(project, `${clip.id}-copy`);
    copy.start = op.at === undefined ? clip.start + clip.duration : op.at;
    requireFree(track, copy.start, copy.duration);
    track.clips.push(copy);
    track.clips.sort((a, b) => a.start - b.start);
    ctx.created.push(copy.id);
  },

  freezeClip(project, op, ctx) {
    if (op.at !== undefined) {
      HANDLERS.splitClip(project, { clipId: op.clipId, at: op.at }, ctx);
      const tail = ctx.created.at(-1);
      const { clip } = findClip(project, tail);
      if (clip.type !== 'video') throw new Error('only video clips can be frozen');
      clip.freeze = true;
      return;
    }
    const { clip } = findClip(project, op.clipId);
    if (clip.type !== 'video') throw new Error('only video clips can be frozen');
    clip.freeze = true;
  },

  reverseClip(project, op) {
    const { clip } = findClip(project, op.clipId);
    if (clip.type !== 'video') throw new Error('only video clips can be reversed');
    clip.reverse = true;
  },

  setSpeed(project, op) {
    const { clip } = findClip(project, op.clipId);
    if (clip.type !== 'video') throw new Error('only video clips have a playback speed');
    clip.speed = requireNumber(op.speed, 'speed', 0.25, 4);
  },

  detachAudio(project, op, ctx) {
    const { clip } = findClip(project, op.clipId);
    if (clip.type !== 'video') throw new Error('only a video clip has audio to detach');
    const media = (project.media ?? []).find((item) => item.id === clip.media);
    if (!media) throw new Error(`clip "${clip.id}" has no media item`);
    project.media ??= [];
    let audio = project.media.find((item) => item.kind === 'audio' && item.src === media.src);
    if (!audio) {
      audio = { id: uniqueId(project, `${media.id}-audio`), kind: 'audio', src: media.src, name: media.name ?? media.id };
      if (media.duration) audio.duration = media.duration;
      project.media.push(audio);
    }
    const start = clip.start;
    let audioTrack = project.tracks.find((item) => item.type === 'audio' && !overlaps(item, start, clip.duration));
    if (!audioTrack) audioTrack = HANDLERS.addTrack(project, { type: 'audio', name: 'Detached audio' });
    const audioClip = {
      id: uniqueId(project, `${clip.id}-audio`),
      type: 'audio',
      media: audio.id,
      start,
      duration: clip.duration,
      volume: 1,
    };
    if (clip.trimStart) audioClip.trimStart = clip.trimStart;
    audioTrack.clips.push(audioClip);
    audioTrack.clips.sort((a, b) => a.start - b.start);
    clip.muted = true;
    ctx.created.push(audioClip.id);
  },

  setKeyframes(project, op) {
    const { clip } = findClip(project, op.clipId);
    if (!KEYFRAME_PROPS.includes(op.property)) throw new Error(`property must be one of ${KEYFRAME_PROPS.join(', ')}`);
    if (!Array.isArray(op.points) || op.points.length === 0) throw new Error('points must be a non-empty array');
    if (op.points.length > 32) throw new Error('at most 32 keyframes per property');
    const points = op.points
      .map((point) => {
        if (!isObject(point)) throw new Error('each point is {t, v, ease?}');
        const t = Math.round(point.t);
        if (!Number.isInteger(t) || t < 0 || t > clip.duration) throw new Error(`point t=${point.t} is outside the clip (0-${clip.duration} ms)`);
        if (!isNumber(point.v)) throw new Error('point v must be a number');
        const entry = { t, v: point.v };
        if (point.ease !== undefined) {
          if (!EASE_VALUES.includes(point.ease)) throw new Error(`ease must be one of ${EASE_VALUES.join(', ')}`);
          entry.ease = point.ease;
        }
        return entry;
      })
      .sort((a, b) => a.t - b.t);

    clip.keyframes ??= {};
    if (op.mode === 'append' && Array.isArray(clip.keyframes[op.property])) {
      const merged = [...clip.keyframes[op.property].filter((point) => !points.some((next) => next.t === point.t)), ...points];
      clip.keyframes[op.property] = merged.sort((a, b) => a.t - b.t);
    } else {
      clip.keyframes[op.property] = points;
    }
  },

  removeKeyframe(project, op) {
    const { clip } = findClip(project, op.clipId);
    const list = clip.keyframes?.[op.property];
    if (!Array.isArray(list) || !list.length) throw new Error(`clip "${clip.id}" has no ${op.property} keyframes`);
    let best = 0;
    for (let i = 1; i < list.length; i += 1) {
      if (Math.abs(list[i].t - op.t) < Math.abs(list[best].t - op.t)) best = i;
    }
    list.splice(best, 1);
    if (!list.length) delete clip.keyframes[op.property];
    if (clip.keyframes && !Object.keys(clip.keyframes).length) delete clip.keyframes;
  },

  clearKeyframes(project, op) {
    const { clip } = findClip(project, op.clipId);
    if (op.property === undefined) delete clip.keyframes;
    else if (clip.keyframes) {
      delete clip.keyframes[op.property];
      if (!Object.keys(clip.keyframes).length) delete clip.keyframes;
    }
  },

  setGrade(project, op) {
    const { clip } = findClip(project, op.clipId);
    if (op.grade === null) delete clip.grade;
    else if (isObject(op.grade)) clip.grade = clone(op.grade);
    else throw new Error('grade must be an object or null');
  },

  setEffects(project, op) {
    const { clip } = findClip(project, op.clipId);
    if (op.effects === null) {
      delete clip.effects;
      return;
    }
    if (!Array.isArray(op.effects)) throw new Error('effects must be an array or null');
    if (op.effects.length > MAX_EFFECTS) throw new Error(`a clip holds at most ${MAX_EFFECTS} effects`);
    clip.effects = op.effects.map((effect) => {
      if (!isObject(effect)) throw new Error('each effect must be an object');
      if (!EFFECT_TYPES.includes(effect.type)) {
        throw new Error(`unknown effect "${effect.type}" (allowed: ${EFFECT_TYPES.join(', ')})`);
      }
      return { type: effect.type, ...effectDefaults(effect.type), ...clone(effect) };
    });
  },

  addEffect(project, op) {
    const { clip } = findClip(project, op.clipId);
    if (!EFFECT_TYPES.includes(op.type)) {
      throw new Error(`unknown effect "${op.type}" (allowed: ${EFFECT_TYPES.join(', ')})`);
    }
    const list = clip.effects ?? [];
    if (list.length >= MAX_EFFECTS) throw new Error(`a clip holds at most ${MAX_EFFECTS} effects`);
    const params = op.params === undefined ? {} : op.params;
    if (!isObject(params)) throw new Error('params must be an object');
    clip.effects = [...list, { type: op.type, ...effectDefaults(op.type), ...clone(params) }];
  },

  removeEffect(project, op) {
    const { clip } = findClip(project, op.clipId);
    const list = clip.effects ?? [];
    const index = op.index ?? 0;
    if (!Number.isInteger(index) || index < 0 || index >= list.length) {
      throw new Error(list.length ? `index must be 0-${list.length - 1}` : 'this clip has no effects');
    }
    const next = list.filter((_, i) => i !== index);
    if (next.length) clip.effects = next;
    else delete clip.effects;
  },

  setCurves(project, op) {
    const { clip } = findClip(project, op.clipId);
    if (op.curves === null) delete clip.curves;
    else if (isObject(op.curves)) clip.curves = clone(op.curves);
    else throw new Error('curves must be an object or null');
  },

  setWheels(project, op) {
    const { clip } = findClip(project, op.clipId);
    if (op.wheels === null) delete clip.wheels;
    else if (isObject(op.wheels)) clip.wheels = clone(op.wheels);
    else throw new Error('wheels must be an object or null');
  },

  setHsl(project, op) {
    const { clip } = findClip(project, op.clipId);
    if (op.hsl === null) delete clip.hsl;
    else if (isObject(op.hsl)) clip.hsl = clone(op.hsl);
    else throw new Error('hsl must be an object or null');
  },

  applyLook(project, op) {
    const { clip } = findClip(project, op.clipId);
    const patch = lookPatch(op.look);
    if (!patch) throw new Error(`unknown look "${op.look}" (allowed: ${LOOK_IDS.join(', ')})`);
    for (const key of ['grade', 'curves', 'wheels', 'hsl', 'effects']) {
      if (patch[key] === undefined) delete clip[key];
      else clip[key] = clone(patch[key]);
    }
  },

  motionPreset(project, op) {
    const { clip } = findClip(project, op.clipId);
    const built = motionKeyframes(op.preset, clip.duration);
    if (!built) throw new Error(`unknown motion preset "${op.preset}" (allowed: ${MOTION_IDS.join(', ')})`);
    clip.keyframes = { ...(clip.keyframes ?? {}), ...built };
  },

  setTransition(project, op) {
    const { clip } = findClip(project, op.clipId);
    if (!op.asset) throw new Error('needs a transition asset id');
    clip.transitionIn = {
      asset: op.asset,
      duration: Math.round(requireNumber(op.duration ?? 400, 'duration', 100, 2000)),
    };
    if (op.params) clip.transitionIn.params = clone(op.params);
  },

  setAnimation(project, op) {
    const { clip } = findClip(project, op.clipId);
    if (clip.type !== 'text') throw new Error('only text clips animate in and out');
    const phase = op.phase ?? 'in';
    if (!['in', 'out'].includes(phase)) throw new Error('phase must be "in" or "out"');
    if (!op.asset) throw new Error('needs a text animation asset id');
    const slot = phase === 'in' ? 'animateIn' : 'animateOut';
    clip[slot] = {
      asset: op.asset,
      duration: Math.round(requireNumber(op.duration ?? 600, 'duration', 50, 3000)),
    };
    if (op.params) clip[slot].params = clone(op.params);
  },

  addCaptions(project, op, ctx) {
    if (!Array.isArray(op.cues) || !op.cues.length) throw new Error('cues must be a non-empty array of {start, end, text}');
    let track;
    if (op.track) track = findTrack(project, op.track);
    else {
      track = project.tracks.find((item) => item.id === 'captions' || item.id === 'subs');
      if (!track) track = HANDLERS.addTrack(project, { id: 'captions', type: 'text', name: 'Captions' });
    }
    if (track.type !== 'text') throw new Error('captions live on a text track');

    for (const cue of op.cues) {
      if (!isObject(cue) || typeof cue.text !== 'string') throw new Error('each cue is {start, end, text}');
      const start = Math.round(cue.start);
      const end = Math.round(cue.end);
      if (!Number.isInteger(start) || !Number.isInteger(end)) throw new Error('cue times must be integers in ms');
      if (start < 0 || end > project.duration) throw new Error(`cue ${start}-${end} falls outside the project (0-${project.duration} ms)`);
      if (end - start < 50) throw new Error(`cue "${cue.text}" is shorter than 50 ms`);
      const clash = overlaps(track, start, end - start);
      if (clash) throw new Error(`cue "${cue.text}" overlaps clip "${clash.id}" on track "${track.id}"`);
      const clip = {
        id: uniqueId(project, 'cue'),
        type: 'text',
        start,
        duration: end - start,
        text: cue.text.slice(0, 500),
        style: { ...DEFAULT_CAPTION_STYLE, ...(op.style ?? {}) },
        box: { x: 0.5, y: 0.88, width: 0.9, valign: 'middle' },
      };
      track.clips.push(clip);
      ctx.created.push(clip.id);
    }
    track.clips.sort((a, b) => a.start - b.start);
  },
};

/* -------------------------------------------------------------------------- */
/* execution                                                                  */
/* -------------------------------------------------------------------------- */

function describeErrors(result, limit = 3) {
  return result.errors
    .slice(0, limit)
    .map((error) => `${error.path || 'project'}: ${error.message}`)
    .join('; ');
}

/**
 * Apply operations to a clone. Either the whole list applies and the result
 * validates, or nothing changes and you get the operation that failed.
 *
 * @returns {{ ok: boolean, project: object|null, created: string[], warnings: object[], errors: {op: number, name: string, message: string}[] }}
 */
export function applyOperations(project, operations, { catalog = null } = {}) {
  if (!Array.isArray(operations)) {
    return { ok: false, project: null, created: [], warnings: [], errors: [{ op: -1, name: '', message: 'operations must be an array' }] };
  }
  const draft = project ? clone(project) : {};
  const ctx = { created: [], catalog };
  const errors = [];

  for (let i = 0; i < operations.length; i += 1) {
    const op = operations[i];
    const name = isObject(op) ? op.op ?? op.operation : '';
    const handler = HANDLERS[name];
    if (!handler) {
      errors.push({
        op: i,
        name: String(name || '(missing)'),
        message: `unknown operation. Available: ${OP_NAMES.join(', ')}`,
      });
      return { ok: false, project: null, created: ctx.created, warnings: [], errors };
    }
    try {
      handler(draft, op, ctx);
    } catch (error) {
      errors.push({ op: i, name, message: error.message });
      return { ok: false, project: null, created: ctx.created, warnings: [], errors };
    }
    const check = validateProject(draft, catalog);
    if (!check.ok) {
      errors.push({ op: i, name, message: describeErrors(check) });
      return { ok: false, project: null, created: ctx.created, warnings: [], errors };
    }
  }

  const final = validateProject(draft, catalog);
  if (!final.ok) {
    return { ok: false, project: null, created: ctx.created, warnings: [], errors: [{ op: operations.length - 1, name: 'validate', message: describeErrors(final) }] };
  }
  return { ok: true, project: draft, created: ctx.created, warnings: final.warnings, errors: [] };
}

/**
 * The browser path: mutate an existing object in place so the document can keep
 * its undo stack. Throws an Error whose message names the failing operation.
 */
export function applyOperationsInPlace(project, operations, { catalog = null } = {}) {
  const result = applyOperations(project, operations, { catalog });
  if (!result.ok) {
    const first = result.errors[0];
    throw new Error(`operation ${first.op} (${first.name || '?'}): ${first.message}`);
  }
  for (const key of Object.keys(project)) delete project[key];
  Object.assign(project, result.project);
  return result;
}

/** A compact, token-cheap summary an agent can read before editing. */
export function describeProject(project) {
  if (!project) return { ok: false, error: 'no project' };
  const clips = [];
  const trackSummary = project.tracks.map((track) => {
    for (const clip of track.clips) {
      const entry = {
        id: clip.id,
        type: clip.type,
        track: track.id,
        start: clip.start,
        duration: clip.duration,
        end: clip.start + clip.duration,
      };
      if (clip.text) entry.text = clip.text.length > 60 ? `${clip.text.slice(0, 57)}…` : clip.text;
      if (clip.media) entry.media = clip.media;
      if (clip.sound) entry.sound = clip.sound.asset;
      const effects = ['crop', 'flip', 'grade', 'curves', 'wheels', 'hsl', 'mask', 'key', 'blend'].filter((key) => clip[key] !== undefined);
      if (effects.length) entry.look = effects;
      if (clip.effects?.length) entry.effects = clip.effects.map((effect) => effect.type);
      if (clip.keyframes) entry.keyframes = Object.keys(clip.keyframes);
      if (clip.transitionIn) entry.transitionIn = clip.transitionIn.asset;
      clips.push(entry);
    }
    return { id: track.id, type: track.type, name: track.name, clips: track.clips.length, muted: Boolean(track.muted) };
  });

  return {
    ok: true,
    id: project.id,
    name: project.name,
    duration: project.duration,
    canvas: project.canvas,
    media: (project.media ?? []).map(({ id, kind, src, name }) => ({ id, kind, src, name })),
    tracks: trackSummary,
    clips: clips.sort((a, b) => a.start - b.start),
  };
}

export { validateProject, formatValidation };
