/**
 * Strict validator for timeline format v1.
 *
 * It mirrors schema/timeline.schema.json and adds the rules a JSON Schema cannot
 * express: unique ids, clip bounds, overlaps, keyframe order, media references,
 * library asset references and library parameter contracts.
 *
 * Pure module: no DOM, no fetch, so the same code runs in the browser and under
 * Node (tools/selftest.mjs uses it).
 */

import { checkEffect, EFFECT_TYPES, MAX_EFFECTS } from '../render/effect-catalog.js';

const ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export const CANVAS_SIZES = {
  '16:9': { width: 1920, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
  '1:1': { width: 1080, height: 1080 },
  '4:5': { width: 1080, height: 1350 },
};

export const ASPECT_VALUES = Object.keys(CANVAS_SIZES);
export const BLEND_VALUES = [
  'normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten',
  'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion',
];
export const MASK_SHAPES = ['rect', 'ellipse', 'triangle', 'polygon'];
export const FLIP_VALUES = ['none', 'horizontal', 'vertical', 'both'];
export const GRADE_KEYS = [
  'exposure', 'brightness', 'contrast', 'saturation', 'vibrance',
  'temperature', 'tint', 'hue',
  'highlights', 'shadows', 'whites', 'blacks', 'fade',
  'vignette', 'blur', 'grain', 'clarity',
];
export const CURVE_CHANNELS = ['master', 'r', 'g', 'b'];
export const WHEEL_BANDS = ['shadows', 'midtones', 'highlights'];
export const HSL_BAND_KEYS = ['reds', 'yellows', 'greens', 'cyans', 'blues', 'magentas'];
export const EFFECT_VALUES = EFFECT_TYPES;

export const FPS_VALUES = [24, 25, 30, 50, 60];
export const EASE_VALUES = ['linear', 'easeIn', 'easeOut', 'easeInOut', 'step'];
export const FONT_VALUES = ['sans', 'serif', 'mono', 'condensed'];
export const WEIGHT_VALUES = [300, 400, 500, 600, 700, 800, 900];
export const KEYFRAME_PROPS = ['opacity', 'volume', 'x', 'y', 'scale', 'rotate', 'speed'];
export const TRACK_TYPES = ['video', 'text', 'audio'];

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);

/** Turn the asset files into the lookup the validator and the model share. */
export function catalogFromAssets(assets) {
  const map = new Map();
  for (const asset of assets) {
    map.set(asset.id, {
      ...asset,
      paramMap: new Map((asset.params ?? []).map((p) => [p.key, p])),
    });
  }
  return map;
}

/**
 * @param {unknown} input parsed JSON
 * @param {Map<string, object>|null} catalog result of catalogFromAssets(); without
 *   it, library references are checked against the known id list only.
 * @returns {{ ok: boolean, errors: {path: string, message: string}[], warnings: {path: string, message: string}[] }}
 */
export function validateProject(input, catalog = null) {
  const errors = [];
  const warnings = [];
  const fail = (path, message) => errors.push({ path, message });
  const warn = (path, message) => warnings.push({ path, message });

  if (!isObject(input)) {
    fail('', 'the project must be a JSON object');
    return { ok: false, errors, warnings };
  }

  // ---------------------------------------------------------------- top level
  for (const key of ['schemaVersion', 'id', 'name', 'canvas', 'duration', 'tracks']) {
    if (input[key] === undefined) fail(key, 'is required');
  }
  for (const key of Object.keys(input)) {
    if (!['schemaVersion', 'id', 'name', 'description', 'canvas', 'duration', 'media', 'tracks'].includes(key)) {
      fail(key, 'unknown property (the format rejects unknown keys)');
    }
  }
  if (input.schemaVersion !== undefined && input.schemaVersion !== 1) {
    fail('schemaVersion', `must be 1, got ${JSON.stringify(input.schemaVersion)}`);
  }
  checkId(input.id, 'id', fail);
  if (typeof input.name !== 'string' || input.name.length < 1 || input.name.length > 120) {
    fail('name', 'must be a string of 1 to 120 characters');
  }
  if (input.description !== undefined && (typeof input.description !== 'string' || input.description.length > 500)) {
    fail('description', 'must be a string of at most 500 characters');
  }
  if (!input.canvas) {
    // reported above
  } else if (!isObject(input.canvas)) {
    fail('canvas', 'must be an object');
  } else {
    for (const key of ['aspect', 'fps', 'background']) {
      if (input.canvas[key] === undefined) fail(`canvas.${key}`, 'is required');
    }
    for (const key of Object.keys(input.canvas)) {
      if (!['aspect', 'fps', 'background'].includes(key)) fail(`canvas.${key}`, 'unknown property');
    }
    if (!ASPECT_VALUES.includes(input.canvas.aspect)) {
      fail('canvas.aspect', `must be one of ${ASPECT_VALUES.join(', ')}`);
    }
    if (!FPS_VALUES.includes(input.canvas.fps)) {
      fail('canvas.fps', `must be one of ${FPS_VALUES.join(', ')}`);
    }
    checkColor(input.canvas.background, 'canvas.background', fail);
  }
  if (input.duration !== undefined && (!Number.isInteger(input.duration) || input.duration < 500 || input.duration > 600000)) {
    fail('duration', 'must be an integer number of milliseconds between 500 and 600000');
  }

  // ------------------------------------------------------------------- media
  const mediaById = new Map();
  if (input.media !== undefined) {
    if (!Array.isArray(input.media)) {
      fail('media', 'must be an array');
    } else {
      if (input.media.length > 200) fail('media', 'allows at most 200 items');
      input.media.forEach((item, i) => {
        const path = `media[${i}]`;
        if (!isObject(item)) return fail(path, 'must be an object');
        for (const key of Object.keys(item)) {
          if (!['id', 'kind', 'src', 'name', 'duration', 'width', 'height'].includes(key)) fail(`${path}.${key}`, 'unknown property');
        }
        for (const key of ['width', 'height']) {
          if (item[key] !== undefined && (!Number.isInteger(item[key]) || item[key] < 1)) {
            fail(`${path}.${key}`, 'must be a positive integer');
          }
        }
        checkId(item.id, `${path}.id`, fail);
        if (mediaById.has(item.id)) fail(`${path}.id`, `duplicate media id "${item.id}"`);
        mediaById.set(item.id, item);
        if (!['video', 'image', 'audio'].includes(item.kind)) fail(`${path}.kind`, 'must be video, image or audio');
        if (typeof item.src !== 'string' || item.src.length < 1 || item.src.length > 500) {
          fail(`${path}.src`, 'must be a string of 1 to 500 characters');
        }
        if (item.duration !== undefined && (!Number.isInteger(item.duration) || item.duration < 0)) {
          fail(`${path}.duration`, 'must be a non-negative integer');
        }
      });
    }
  }

  // ------------------------------------------------------------------ tracks
  const clipIds = new Set();
  const trackIds = new Set();

  if (!Array.isArray(input.tracks) || input.tracks.length === 0) {
    if (input.tracks !== undefined) fail('tracks', 'must be an array with at least one track');
  } else {
    if (input.tracks.length > 16) fail('tracks', 'allows at most 16 tracks');
    input.tracks.forEach((track, ti) => {
      const path = `tracks[${ti}]`;
      if (!isObject(track)) return fail(path, 'must be an object');
      for (const key of Object.keys(track)) {
        if (!['id', 'name', 'type', 'muted', 'hidden', 'locked', 'solo', 'volume', 'clips'].includes(key)) fail(`${path}.${key}`, 'unknown property');
      }
      checkId(track.id, `${path}.id`, fail);
      if (trackIds.has(track.id)) fail(`${path}.id`, `duplicate track id "${track.id}"`);
      trackIds.add(track.id);
      if (!TRACK_TYPES.includes(track.type)) fail(`${path}.type`, 'must be video, text or audio');
      if (track.name !== undefined && (typeof track.name !== 'string' || track.name.length > 80)) {
        fail(`${path}.name`, 'must be a string of at most 80 characters');
      }
      for (const key of ['muted', 'hidden', 'locked', 'solo']) {
        if (track[key] !== undefined && typeof track[key] !== 'boolean') fail(`${path}.${key}`, 'must be a boolean');
      }
      if (track.volume !== undefined && (!isNumber(track.volume) || track.volume < 0 || track.volume > 2)) {
        fail(`${path}.volume`, 'must be a number between 0 and 2');
      }
      if (!Array.isArray(track.clips)) {
        if (track.clips !== undefined) fail(`${path}.clips`, 'must be an array');
        return;
      }
      if (track.clips.length > 100) fail(`${path}.clips`, 'allows at most 100 clips');

      track.clips.forEach((clip, ci) => {
        checkClip(clip, `${path}.clips[${ci}]`, track, input, { fail, warn, mediaById, clipIds, catalog });
      });

      checkTrackTiming(track, path, input.duration, fail);
    });
  }

  return { ok: errors.length === 0, errors, warnings };
}

/* -------------------------------------------------------------------------- */
/* clips                                                                      */
/* -------------------------------------------------------------------------- */

function checkClip(clip, path, track, project, ctx) {
  const { fail, mediaById, clipIds, catalog, warn } = ctx;
  if (!isObject(clip)) return fail(path, 'must be an object');

  checkId(clip.id, `${path}.id`, fail);
  if (clipIds.has(clip.id)) fail(`${path}.id`, `duplicate clip id "${clip.id}" (ids must be unique across the project)`);
  clipIds.add(clip.id);

  if (!Number.isInteger(clip.start) || clip.start < 0 || clip.start > 600000) {
    fail(`${path}.start`, 'must be an integer number of milliseconds between 0 and 600000');
  }
  if (!Number.isInteger(clip.duration) || clip.duration < 50 || clip.duration > 600000) {
    fail(`${path}.duration`, 'must be an integer number of milliseconds between 50 and 600000');
  }
  if (Number.isInteger(clip.start) && Number.isInteger(clip.duration) && Number.isInteger(project.duration)) {
    if (clip.start + clip.duration > project.duration) {
      fail(`${path}`, `runs to ${clip.start + clip.duration} ms but the project is ${project.duration} ms long`);
    }
  }
  if (clip.opacity !== undefined && (!isNumber(clip.opacity) || clip.opacity < 0 || clip.opacity > 1)) {
    fail(`${path}.opacity`, 'must be a number between 0 and 1');
  }
  if (clip.transform !== undefined) {
    const t = clip.transform;
    if (!isObject(t)) fail(`${path}.transform`, 'must be an object');
    else {
      for (const key of Object.keys(t)) {
        if (!['x', 'y', 'scale', 'rotate'].includes(key)) fail(`${path}.transform.${key}`, 'unknown property');
      }
      for (const key of ['x', 'y']) {
        if (t[key] !== undefined && (!isNumber(t[key]) || t[key] < -2 || t[key] > 2)) {
          fail(`${path}.transform.${key}`, 'must be a number between -2 and 2 (canvas fractions from the centre)');
        }
      }
      if (t.scale !== undefined && (!isNumber(t.scale) || t.scale < 0.05 || t.scale > 8)) {
        fail(`${path}.transform.scale`, 'must be a number between 0.05 and 8');
      }
      if (t.rotate !== undefined && (!isNumber(t.rotate) || t.rotate < -360 || t.rotate > 360)) {
        fail(`${path}.transform.rotate`, 'must be a number of degrees between -360 and 360');
      }
    }
  }

  checkKeyframes(clip.keyframes, `${path}.keyframes`, clip.duration, fail, warn);

  if (clip.transitionIn !== undefined) {
    const t = clip.transitionIn;
    const p = `${path}.transitionIn`;
    if (!isObject(t)) fail(p, 'must be an object');
    else {
      for (const key of Object.keys(t)) {
        if (!['asset', 'duration', 'params'].includes(key)) fail(`${p}.${key}`, 'unknown property');
      }
      checkLibraryRef(t.asset, 'transition', p, catalog, fail);
      if (!Number.isInteger(t.duration) || t.duration < 100 || t.duration > 2000) {
        fail(`${p}.duration`, 'must be an integer between 100 and 2000 ms');
      }
      checkParams(t.params, t.asset, `${p}.params`, catalog, fail);
    }
  }

  const allowed = {
    video: ['video', 'image'],
    text: ['text'],
    audio: ['audio'],
  };
  if (allowed[track.type] && !allowed[track.type].includes(clip.type)) {
    fail(`${path}.type`, `"${clip.type}" is not allowed on a "${track.type}" track`);
  }

  if (clip.type === 'text') checkTextClip(clip, path, ctx);
  if (clip.type === 'video' || clip.type === 'image') checkVisualClip(clip, path, mediaById, fail);
  if (clip.type === 'audio') checkAudioClip(clip, path, ctx);
  if (clip.type !== 'audio') checkVisualEffects(clip, path, fail);
}

const TEXT_KEYS = [
  'type', 'id', 'start', 'duration', 'opacity', 'transform', 'keyframes', 'transitionIn',
  'text', 'style', 'box', 'animateIn', 'animateOut',
];

function checkTextClip(clip, path, ctx) {
  const { fail, catalog } = ctx;
  for (const key of Object.keys(clip)) {
    if (!TEXT_KEYS.includes(key) && !VISUAL_EFFECT_KEYS.includes(key)) {
      fail(`${path}.${key}`, 'unknown property on a text clip');
    }
  }
  if (typeof clip.text !== 'string' || clip.text.length < 1 || clip.text.length > 500) {
    fail(`${path}.text`, 'must be a string of 1 to 500 characters');
  }
  if (!isObject(clip.style)) {
    fail(`${path}.style`, 'is required and must be an object');
  } else {
    const s = clip.style;
    for (const key of Object.keys(s)) {
      if (!['font', 'size', 'weight', 'color', 'align', 'lineHeight', 'stroke', 'shadow', 'plate'].includes(key)) fail(`${path}.style.${key}`, 'unknown property');
    }
    for (const key of ['font', 'size', 'weight', 'color', 'align']) {
      if (s[key] === undefined) fail(`${path}.style.${key}`, 'is required');
    }
    if (!FONT_VALUES.includes(s.font)) fail(`${path}.style.font`, `must be one of ${FONT_VALUES.join(', ')}`);
    if (!isNumber(s.size) || s.size < 0.02 || s.size > 0.35) {
      fail(`${path}.style.size`, 'must be a fraction of canvas height between 0.02 and 0.35');
    }
    if (!WEIGHT_VALUES.includes(s.weight)) fail(`${path}.style.weight`, `must be one of ${WEIGHT_VALUES.join(', ')}`);
    checkColor(s.color, `${path}.style.color`, fail);
    if (!['left', 'center', 'right'].includes(s.align)) fail(`${path}.style.align`, 'must be left, center or right');
    if (s.lineHeight !== undefined && (!isNumber(s.lineHeight) || s.lineHeight < 0.8 || s.lineHeight > 2.5)) {
      fail(`${path}.style.lineHeight`, 'must be a number between 0.8 and 2.5');
    }
    checkStyleEffects(s, path, fail);
  }
  if (!isObject(clip.box)) {
    fail(`${path}.box`, 'is required and must be an object');
  } else {
    const b = clip.box;
    for (const key of Object.keys(b)) {
      if (!['x', 'y', 'width', 'valign'].includes(key)) fail(`${path}.box.${key}`, 'unknown property');
    }
    for (const key of ['x', 'y', 'width', 'valign']) {
      if (b[key] === undefined) fail(`${path}.box.${key}`, 'is required');
    }
    for (const key of ['x', 'y']) {
      if (!isNumber(b[key]) || b[key] < 0 || b[key] > 1) fail(`${path}.box.${key}`, 'must be a number between 0 and 1');
    }
    if (!isNumber(b.width) || b.width < 0.05 || b.width > 1) {
      fail(`${path}.box.width`, 'must be a number between 0.05 and 1 (fraction of canvas width)');
    }
    if (!['top', 'middle', 'bottom'].includes(b.valign)) fail(`${path}.box.valign`, 'must be top, middle or bottom');
  }

  for (const slot of ['animateIn', 'animateOut']) {
    if (clip[slot] === undefined) continue;
    const p = `${path}.${slot}`;
    const a = clip[slot];
    if (!isObject(a)) {
      fail(p, 'must be an object');
      continue;
    }
    for (const key of Object.keys(a)) {
      if (!['asset', 'duration', 'params'].includes(key)) fail(`${p}.${key}`, 'unknown property');
    }
    checkLibraryRef(a.asset, 'text-animation', p, catalog, fail);
    if (!Number.isInteger(a.duration) || a.duration < 50 || a.duration > 3000) {
      fail(`${p}.duration`, 'must be an integer between 50 and 3000 ms');
    }
    if (Number.isInteger(a.duration) && Number.isInteger(clip.duration) && a.duration > clip.duration) {
      fail(`${p}.duration`, `is ${a.duration} ms but the clip is only ${clip.duration} ms long`);
    }
    checkParams(a.params, a.asset, `${p}.params`, catalog, fail);
  }
}

function checkStyleEffects(style, path, fail) {
  if (style.stroke !== undefined) {
    const s = style.stroke;
    if (!isObject(s)) fail(`${path}.style.stroke`, 'must be an object');
    else {
      for (const key of Object.keys(s)) {
        if (!['color', 'width'].includes(key)) fail(`${path}.style.stroke.${key}`, 'unknown property');
      }
      checkColor(s.color, `${path}.style.stroke.color`, fail);
      if (s.width !== undefined && (!isNumber(s.width) || s.width < 0 || s.width > 0.2)) {
        fail(`${path}.style.stroke.width`, 'must be between 0 and 0.2 (fraction of font size)');
      }
    }
  }
  if (style.shadow !== undefined) {
    const s = style.shadow;
    if (!isObject(s)) fail(`${path}.style.shadow`, 'must be an object');
    else {
      for (const key of Object.keys(s)) {
        if (!['color', 'blur', 'x', 'y'].includes(key)) fail(`${path}.style.shadow.${key}`, 'unknown property');
      }
      checkColor(s.color, `${path}.style.shadow.color`, fail);
      for (const [key, min, max] of [['blur', 0, 60], ['x', -60, 60], ['y', -60, 60]]) {
        if (s[key] !== undefined && (!isNumber(s[key]) || s[key] < min || s[key] > max)) fail(`${path}.style.shadow.${key}`, `must be between ${min} and ${max}`);
      }
    }
  }
  if (style.plate !== undefined) {
    const p = style.plate;
    if (!isObject(p)) fail(`${path}.style.plate`, 'must be an object');
    else {
      for (const key of Object.keys(p)) {
        if (!['color', 'opacity', 'padding', 'radius'].includes(key)) fail(`${path}.style.plate.${key}`, 'unknown property');
      }
      checkColor(p.color, `${path}.style.plate.color`, fail);
      for (const [key, min, max] of [['opacity', 0, 1], ['padding', 0, 0.5], ['radius', 0, 120]]) {
        if (p[key] !== undefined && (!isNumber(p[key]) || p[key] < min || p[key] > max)) fail(`${path}.style.plate.${key}`, `must be between ${min} and ${max}`);
      }
    }
  }
}

function checkVisualClip(clip, path, mediaById, fail) {
  if (clip.media === undefined) {
    fail(`${path}.media`, 'is required');
  } else if (!mediaById.has(clip.media)) {
    fail(`${path}.media`, `no media item with id "${clip.media}"`);
  } else {
    const item = mediaById.get(clip.media);
    const want = clip.type === 'video' ? 'video' : 'image';
    if (item.kind !== want) fail(`${path}.media`, `points at a "${item.kind}" media item, but this is a "${clip.type}" clip`);
  }
  const base = ['type', 'id', 'start', 'duration', 'opacity', 'transform', 'keyframes', 'transitionIn', 'media', 'fit'];
  const allowed = clip.type === 'video'
    ? [...base, 'trimStart', 'speed', 'loop', 'muted', 'freeze', 'reverse']
    : base;
  for (const key of Object.keys(clip)) {
    if (!allowed.includes(key) && !VISUAL_EFFECT_KEYS.includes(key)) {
      fail(`${path}.${key}`, `unknown property on a ${clip.type} clip`);
    }
  }
  if (clip.fit !== undefined && !['cover', 'contain', 'stretch', 'blur'].includes(clip.fit)) {
    fail(`${path}.fit`, 'must be cover, contain, stretch or blur');
  }
  for (const key of ['freeze', 'reverse']) {
    if (clip[key] !== undefined && typeof clip[key] !== 'boolean') fail(`${path}.${key}`, 'must be a boolean');
  }
  if (clip.trimStart !== undefined && (!Number.isInteger(clip.trimStart) || clip.trimStart < 0)) {
    fail(`${path}.trimStart`, 'must be a non-negative integer');
  }
  if (clip.speed !== undefined && (!isNumber(clip.speed) || clip.speed < 0.25 || clip.speed > 4)) {
    fail(`${path}.speed`, 'must be a number between 0.25 and 4');
  }
  for (const key of ['loop', 'muted']) {
    if (clip[key] !== undefined && typeof clip[key] !== 'boolean') fail(`${path}.${key}`, 'must be a boolean');
  }
}

function checkAudioClip(clip, path, ctx) {
  const { fail, mediaById, catalog } = ctx;
  const allowed = ['type', 'id', 'start', 'duration', 'opacity', 'transform', 'keyframes', 'transitionIn', 'media', 'sound', 'volume', 'fadeIn', 'fadeOut', 'trimStart', 'muted', 'denoise', 'eq'];
  for (const key of Object.keys(clip)) {
    if (!allowed.includes(key)) fail(`${path}.${key}`, `unknown property on an audio clip`);
  }
  const hasMedia = clip.media !== undefined;
  const hasSound = clip.sound !== undefined;
  if (hasMedia === hasSound) {
    fail(`${path}`, 'an audio clip needs exactly one source: "media" or "sound"');
  }
  if (hasMedia) {
    if (!mediaById.has(clip.media)) fail(`${path}.media`, `no media item with id "${clip.media}"`);
    else if (mediaById.get(clip.media).kind !== 'audio') fail(`${path}.media`, 'must point at a kind:"audio" media item');
  }
  if (hasSound) {
    if (!isObject(clip.sound)) {
      fail(`${path}.sound`, 'must be an object');
    } else {
      for (const key of Object.keys(clip.sound)) {
        if (!['asset', 'params'].includes(key)) fail(`${path}.sound.${key}`, 'unknown property');
      }
      checkLibraryRef(clip.sound.asset, 'sfx', `${path}.sound`, catalog, fail);
      checkParams(clip.sound.params, clip.sound.asset, `${path}.sound.params`, catalog, fail);
    }
  }
  if (clip.volume !== undefined && (!isNumber(clip.volume) || clip.volume < 0 || clip.volume > 2)) {
    fail(`${path}.volume`, 'must be a number between 0 and 2');
  }
  for (const key of ['fadeIn', 'fadeOut']) {
    if (clip[key] !== undefined && (!Number.isInteger(clip[key]) || clip[key] < 0 || clip[key] > 10000)) {
      fail(`${path}.${key}`, 'must be an integer between 0 and 10000 ms');
    }
  }
  checkDenoise(clip.denoise, `${path}.denoise`, fail);
  checkEq(clip.eq, `${path}.eq`, fail);
}

function checkDenoise(value, path, fail) {
  if (value === undefined) return;
  if (!isObject(value)) return fail(path, 'must be an object');
  for (const key of Object.keys(value)) {
    if (!['amount', 'highpass', 'gate'].includes(key)) fail(`${path}.${key}`, 'unknown property');
  }
  for (const [key, min, max] of [['amount', 0, 1], ['highpass', 20, 400], ['gate', 0, 1]]) {
    if (value[key] !== undefined && (!isNumber(value[key]) || value[key] < min || value[key] > max)) {
      fail(`${path}.${key}`, `must be between ${min} and ${max}`);
    }
  }
}

function checkEq(value, path, fail) {
  if (value === undefined) return;
  if (!isObject(value)) return fail(path, 'must be an object');
  for (const key of Object.keys(value)) {
    if (!['low', 'mid', 'high'].includes(key)) fail(`${path}.${key}`, 'unknown property');
  }
  for (const key of ['low', 'mid', 'high']) {
    if (value[key] !== undefined && (!isNumber(value[key]) || value[key] < -12 || value[key] > 12)) {
      fail(`${path}.${key}`, 'must be between -12 and 12 dB');
    }
  }
}

function checkKeyframes(keyframes, path, clipDuration, fail, warn) {
  if (keyframes === undefined) return;
  if (!isObject(keyframes)) return fail(path, 'must be an object');
  for (const name of Object.keys(keyframes)) {
    if (!KEYFRAME_PROPS.includes(name)) fail(`${path}.${name}`, `unknown keyframe property (allowed: ${KEYFRAME_PROPS.join(', ')})`);
  }
  for (const [name, list] of Object.entries(keyframes)) {
    const p = `${path}.${name}`;
    if (!Array.isArray(list) || list.length === 0) {
      fail(p, 'must be a non-empty array');
      continue;
    }
    if (list.length > 32) fail(p, 'allows at most 32 keyframes');
    let previous = -1;
    list.forEach((kf, i) => {
      if (!isObject(kf)) return fail(`${p}[${i}]`, 'must be an object');
      for (const key of Object.keys(kf)) {
        if (!['t', 'v', 'ease'].includes(key)) fail(`${p}[${i}].${key}`, 'unknown property');
      }
      if (!Number.isInteger(kf.t) || kf.t < 0) fail(`${p}[${i}].t`, 'must be a non-negative integer (ms from the clip start)');
      if (!isNumber(kf.v)) fail(`${p}[${i}].v`, 'must be a number');
      if (kf.ease !== undefined && !EASE_VALUES.includes(kf.ease)) {
        fail(`${p}[${i}].ease`, `must be one of ${EASE_VALUES.join(', ')}`);
      }
      if (Number.isInteger(kf.t)) {
        if (kf.t < previous) fail(`${p}[${i}].t`, 'keyframes must be sorted ascending by t');
        previous = kf.t;
        if (Number.isInteger(clipDuration) && kf.t > clipDuration) {
          fail(`${p}[${i}].t`, `is ${kf.t} ms but the clip is only ${clipDuration} ms long`);
        }
      }
      if ((name === 'opacity' || name === 'volume') && isNumber(kf.v) && (kf.v < 0 || kf.v > 1)) {
        warn(`${p}[${i}].v`, `${name} is normally 0 to 1; ${kf.v} will be clamped when drawn`);
      }
    });
  }
}

/* -------------------------------------------------------------------------- */
/* tracks, library refs, params                                               */
/* -------------------------------------------------------------------------- */

const VISUAL_EFFECT_KEYS = ['crop', 'flip', 'grade', 'mask', 'key', 'blend', 'curves', 'wheels', 'hsl', 'effects', 'overlay'];

function checkVisualEffects(clip, path, fail) {
  if (clip.crop !== undefined) {
    const crop = clip.crop;
    if (!isObject(crop)) fail(`${path}.crop`, 'must be an object');
    else {
      for (const key of Object.keys(crop)) {
        if (!['x', 'y', 'w', 'h'].includes(key)) fail(`${path}.crop.${key}`, 'unknown property');
      }
      for (const key of ['x', 'y', 'w', 'h']) {
        if (!isNumber(crop[key])) fail(`${path}.crop.${key}`, 'must be a number');
      }
      if (isNumber(crop.x) && (crop.x < 0 || crop.x > 1)) fail(`${path}.crop.x`, 'must be between 0 and 1');
      if (isNumber(crop.y) && (crop.y < 0 || crop.y > 1)) fail(`${path}.crop.y`, 'must be between 0 and 1');
      if (isNumber(crop.w) && (crop.w < 0.02 || crop.w > 1)) fail(`${path}.crop.w`, 'must be between 0.02 and 1');
      if (isNumber(crop.h) && (crop.h < 0.02 || crop.h > 1)) fail(`${path}.crop.h`, 'must be between 0.02 and 1');
      if (isNumber(crop.x) && isNumber(crop.w) && crop.x + crop.w > 1.001) {
        fail(`${path}.crop`, 'x + w must not exceed 1 (the crop stays inside the source)');
      }
      if (isNumber(crop.y) && isNumber(crop.h) && crop.y + crop.h > 1.001) {
        fail(`${path}.crop`, 'y + h must not exceed 1 (the crop stays inside the source)');
      }
    }
  }

  if (clip.flip !== undefined && !FLIP_VALUES.includes(clip.flip)) {
    fail(`${path}.flip`, `must be one of ${FLIP_VALUES.join(', ')}`);
  }

  if (clip.blend !== undefined && !BLEND_VALUES.includes(clip.blend)) {
    fail(`${path}.blend`, `must be one of ${BLEND_VALUES.join(', ')}`);
  }

  if (clip.overlay !== undefined) {
    const o = clip.overlay;
    if (!isObject(o)) fail(`${path}.overlay`, 'must be an object');
    else {
      for (const key of Object.keys(o)) {
        if (!['x', 'y', 'width', 'height', 'radius', 'borderColor', 'borderWidth', 'shadow', 'shadowBlur', 'opacity'].includes(key)) {
          fail(`${path}.overlay.${key}`, 'unknown property');
        }
      }
      for (const key of ['x', 'y']) {
        if (o[key] !== undefined && (!isNumber(o[key]) || o[key] < 0 || o[key] > 1)) fail(`${path}.overlay.${key}`, 'must be between 0 and 1');
      }
      for (const key of ['width', 'height']) {
        if (o[key] !== undefined && (!isNumber(o[key]) || o[key] < 0.02 || o[key] > 1)) fail(`${path}.overlay.${key}`, 'must be between 0.02 and 1');
      }
      if (isNumber(o.x) && isNumber(o.width) && o.x + o.width > 1.001) fail(`${path}.overlay`, 'x + width must not exceed 1');
      if (isNumber(o.y) && isNumber(o.height) && o.y + o.height > 1.001) fail(`${path}.overlay`, 'y + height must not exceed 1');
      for (const [key, min, max] of [['radius', 0, 200], ['borderWidth', 0, 64], ['shadow', 0, 1], ['shadowBlur', 0, 120], ['opacity', 0, 1]]) {
        if (o[key] !== undefined && (!isNumber(o[key]) || o[key] < min || o[key] > max)) fail(`${path}.overlay.${key}`, `must be between ${min} and ${max}`);
      }
      if (o.borderColor !== undefined) checkColor(o.borderColor, `${path}.overlay.borderColor`, fail);
    }
  }

  if (clip.grade !== undefined) {
    const g = clip.grade;
    if (!isObject(g)) fail(`${path}.grade`, 'must be an object');
    else {
      for (const key of Object.keys(g)) {
        if (!GRADE_KEYS.includes(key)) fail(`${path}.grade.${key}`, `unknown grade property (allowed: ${GRADE_KEYS.join(', ')})`);
      }
      const ranges = {
        exposure: [-2, 2], brightness: [-1, 1], contrast: [-1, 1],
        saturation: [-1, 1], vibrance: [-1, 1],
        temperature: [-1, 1], tint: [-1, 1], hue: [-180, 180],
        highlights: [-1, 1], shadows: [-1, 1], whites: [-1, 1], blacks: [-1, 1],
        fade: [0, 1], vignette: [0, 1], blur: [0, 40], grain: [0, 1], clarity: [0, 2],
      };
      for (const [key, [min, max]] of Object.entries(ranges)) {
        if (g[key] === undefined) continue;
        if (!isNumber(g[key])) fail(`${path}.grade.${key}`, 'must be a number');
        else if (g[key] < min || g[key] > max) fail(`${path}.grade.${key}`, `must be between ${min} and ${max}`);
      }
    }
  }

  if (clip.mask !== undefined) {
    const m = clip.mask;
    if (!isObject(m)) fail(`${path}.mask`, 'must be an object');
    else {
      for (const key of Object.keys(m)) {
        if (!['shape', 'x', 'y', 'w', 'h', 'feather', 'invert', 'rotate', 'points'].includes(key)) {
          fail(`${path}.mask.${key}`, 'unknown property');
        }
      }
      if (!MASK_SHAPES.includes(m.shape)) fail(`${path}.mask.shape`, `must be one of ${MASK_SHAPES.join(', ')}`);
      for (const key of ['x', 'y', 'w', 'h']) {
        if (!isNumber(m[key])) fail(`${path}.mask.${key}`, 'must be a number');
      }
      if (isNumber(m.x) && (m.x < -0.5 || m.x > 1.5)) fail(`${path}.mask.x`, 'must be between -0.5 and 1.5');
      if (isNumber(m.y) && (m.y < -0.5 || m.y > 1.5)) fail(`${path}.mask.y`, 'must be between -0.5 and 1.5');
      if (isNumber(m.w) && (m.w < 0.01 || m.w > 2)) fail(`${path}.mask.w`, 'must be between 0.01 and 2');
      if (isNumber(m.h) && (m.h < 0.01 || m.h > 2)) fail(`${path}.mask.h`, 'must be between 0.01 and 2');
      if (m.feather !== undefined && (!isNumber(m.feather) || m.feather < 0 || m.feather > 0.5)) {
        fail(`${path}.mask.feather`, 'must be between 0 and 0.5');
      }
      if (m.rotate !== undefined && (!isNumber(m.rotate) || m.rotate < -180 || m.rotate > 180)) {
        fail(`${path}.mask.rotate`, 'must be between -180 and 180');
      }
      if (m.invert !== undefined && typeof m.invert !== 'boolean') fail(`${path}.mask.invert`, 'must be a boolean');
      if (m.points !== undefined) {
        if (!Array.isArray(m.points) || m.points.length < 3 || m.points.length > 16) {
          fail(`${path}.mask.points`, 'must be an array of 3 to 16 [x, y] pairs');
        } else {
          m.points.forEach((point, i) => {
            if (!Array.isArray(point) || point.length !== 2 || !point.every((value) => isNumber(value) && value >= -0.5 && value <= 1.5)) {
              fail(`${path}.mask.points[${i}]`, 'must be an [x, y] pair of numbers between -0.5 and 1.5');
            }
          });
        }
      }
    }
  }

  if (clip.key !== undefined) {
    const k = clip.key;
    if (!isObject(k)) fail(`${path}.key`, 'must be an object');
    else {
      for (const key of Object.keys(k)) {
        if (!['color', 'tolerance', 'softness', 'spill'].includes(key)) fail(`${path}.key.${key}`, 'unknown property');
      }
      checkColor(k.color, `${path}.key.color`, fail);
      for (const [key, max] of [['tolerance', 1], ['softness', 1], ['spill', 1]]) {
        if (k[key] !== undefined && (!isNumber(k[key]) || k[key] < 0 || k[key] > max)) {
          fail(`${path}.key.${key}`, `must be between 0 and ${max}`);
        }
      }
    }
  }

  if (clip.effects !== undefined) checkEffects(clip.effects, `${path}.effects`, fail);
  if (clip.curves !== undefined) checkCurves(clip.curves, `${path}.curves`, fail);
  if (clip.wheels !== undefined) checkWheels(clip.wheels, `${path}.wheels`, fail);
  if (clip.hsl !== undefined) checkHsl(clip.hsl, `${path}.hsl`, fail);
}

function checkEffects(list, path, fail) {
  if (!Array.isArray(list)) return fail(path, 'must be an array');
  if (list.length > MAX_EFFECTS) fail(path, `allows at most ${MAX_EFFECTS} effects`);
  list.forEach((effect, index) => {
    for (const problem of checkEffect(effect)) {
      fail(`${path}[${index}]${problem.path}`, problem.message);
    }
  });
}

function checkCurves(curves, path, fail) {
  if (!isObject(curves)) return fail(path, 'must be an object');
  const channels = Object.keys(curves);
  if (!channels.length) return fail(path, 'must define at least one channel');
  for (const channel of channels) {
    if (!CURVE_CHANNELS.includes(channel)) {
      fail(`${path}.${channel}`, `unknown curve channel (allowed: ${CURVE_CHANNELS.join(', ')})`);
      continue;
    }
    const points = curves[channel];
    const p = `${path}.${channel}`;
    if (!Array.isArray(points) || points.length < 2 || points.length > 10) {
      fail(p, 'must be an array of 2 to 10 [x, y] points');
      continue;
    }
    let previous = -1;
    points.forEach((point, index) => {
      if (!Array.isArray(point) || point.length !== 2 || !point.every(isNumber)) {
        return fail(`${p}[${index}]`, 'must be an [x, y] pair of numbers');
      }
      if (point[0] < 0 || point[0] > 1 || point[1] < 0 || point[1] > 1) {
        fail(`${p}[${index}]`, 'x and y must be between 0 and 1');
      }
      if (point[0] <= previous) fail(`${p}[${index}].x`, 'x must increase from one point to the next');
      previous = point[0];
    });
  }
}

function checkWheels(wheels, path, fail) {
  if (!isObject(wheels)) return fail(path, 'must be an object');
  for (const band of Object.keys(wheels)) {
    if (!WHEEL_BANDS.includes(band)) {
      fail(`${path}.${band}`, `unknown colour wheel (allowed: ${WHEEL_BANDS.join(', ')})`);
      continue;
    }
    const wheel = wheels[band];
    const p = `${path}.${band}`;
    if (!isObject(wheel)) {
      fail(p, 'must be an object with x, y and l');
      continue;
    }
    for (const key of Object.keys(wheel)) {
      if (!['x', 'y', 'l'].includes(key)) fail(`${p}.${key}`, 'unknown property');
    }
    for (const key of ['x', 'y', 'l']) {
      if (wheel[key] !== undefined && !isNumber(wheel[key])) fail(`${p}.${key}`, 'must be a number');
    }
    for (const key of ['x', 'y']) {
      if (wheel[key] === undefined) fail(`${p}.${key}`, 'is required');
      else if (wheel[key] < -1 || wheel[key] > 1) fail(`${p}.${key}`, 'must be between -1 and 1');
    }
    if (wheel.l !== undefined && (wheel.l < -0.5 || wheel.l > 0.5)) {
      fail(`${p}.l`, 'must be between -0.5 and 0.5');
    }
  }
}

function checkHsl(hsl, path, fail) {
  if (!isObject(hsl)) return fail(path, 'must be an object keyed by colour band');
  for (const band of Object.keys(hsl)) {
    if (!HSL_BAND_KEYS.includes(band)) {
      fail(`${path}.${band}`, `unknown colour band (allowed: ${HSL_BAND_KEYS.join(', ')})`);
      continue;
    }
    const bandValue = hsl[band];
    const p = `${path}.${band}`;
    if (!isObject(bandValue)) {
      fail(p, 'must be an object with h, s and l');
      continue;
    }
    for (const key of Object.keys(bandValue)) {
      if (!['h', 's', 'l'].includes(key)) fail(`${p}.${key}`, 'unknown property');
    }
    const ranges = { h: [-60, 60], s: [-1, 1], l: [-1, 1] };
    for (const [key, [min, max]] of Object.entries(ranges)) {
      if (bandValue[key] === undefined) continue;
      if (!isNumber(bandValue[key])) fail(`${p}.${key}`, 'must be a number');
      else if (bandValue[key] < min || bandValue[key] > max) fail(`${p}.${key}`, `must be between ${min} and ${max}`);
    }
  }
}

function checkTrackTiming(track, path, projectDuration, fail) {
  if (!Array.isArray(track.clips)) return;
  const clips = [...track.clips].filter(isObject).sort((a, b) => (a.start ?? 0) - (b.start ?? 0));

  for (let i = 1; i < clips.length; i += 1) {
    const previous = clips[i - 1];
    const clip = clips[i];
    if (!Number.isInteger(previous.start) || !Number.isInteger(clip.start)) continue;
    const previousEnd = previous.start + (previous.duration ?? 0);
    const overlap = previousEnd - clip.start;
    if (overlap <= 0) continue;

    if (track.type === 'audio') continue; // sounds layer freely

    const allowance = isObject(clip.transitionIn) ? clip.transitionIn.duration ?? 0 : 0;
    if (overlap > allowance) {
      fail(
        `${path}.clips`,
        `"${clip.id}" starts ${overlap} ms before "${previous.id}" ends, but ${allowance ? `its transitionIn is only ${allowance} ms` : 'it has no transitionIn'} (clips on a ${track.type} track may not overlap)`,
      );
    }
  }

}

function checkLibraryRef(id, category, path, catalog, fail) {
  const known = /^(text|transition|sfx)\/[a-z0-9-]+$/.test(id ?? '');
  if (!known) return fail(`${path}.asset`, `"${id}" is not a library asset id`);
  const prefix = { transition: 'transition/', 'text-animation': 'text/', sfx: 'sfx/' }[category];
  if (!id.startsWith(prefix)) {
    return fail(`${path}.asset`, `"${id}" is not a ${category} asset (expected a "${prefix}…" id)`);
  }
  if (catalog && !catalog.has(id)) fail(`${path}.asset`, `"${id}" is not in assets/library/index.json`);
}

function checkParams(params, assetId, path, catalog, fail) {
  if (params === undefined) return;
  if (!isObject(params)) return fail(path, 'must be an object');
  if (Object.keys(params).length > 12) fail(path, 'allows at most 12 parameters');

  const asset = catalog?.get(assetId);
  const declared = asset?.paramMap;

  for (const [key, value] of Object.entries(params)) {
    const p = `${path}.${key}`;
    if (!['number', 'string', 'boolean'].includes(typeof value)) {
      return fail(p, 'parameter values must be a number, string or boolean');
    }
    if (declared && !declared.has(key)) {
      fail(p, `"${assetId}" has no parameter "${key}" (declares: ${[...declared.keys()].join(', ') || 'none'})`);
      continue;
    }
    if (!declared) continue;
    const spec = declared.get(key);
    if (spec.type === 'number') {
      if (typeof value !== 'number' || !Number.isFinite(value)) fail(p, 'must be a number');
      else if ((spec.min !== undefined && value < spec.min) || (spec.max !== undefined && value > spec.max)) {
        fail(p, `must be between ${spec.min} and ${spec.max}`);
      }
    } else if (spec.type === 'boolean') {
      if (typeof value !== 'boolean') fail(p, 'must be true or false');
    } else if (spec.type === 'enum') {
      if (!(spec.options ?? []).includes(value)) fail(p, `must be one of ${(spec.options ?? []).join(', ')}`);
    }
  }
}

function checkId(value, path, fail) {
  if (typeof value !== 'string' || !ID_RE.test(value)) {
    fail(path, 'must be a lowercase slug matching ^[a-z0-9][a-z0-9_-]{0,63}$');
  }
}

function checkColor(value, path, fail) {
  if (typeof value !== 'string' || !COLOR_RE.test(value)) fail(path, 'must be a hex colour like "#07070B"');
}

/** One-line-per-error text for a UI panel or the console. */
export function formatValidation(result, limit = Infinity) {
  const lines = result.errors.slice(0, limit).map((e) => (e.path ? `${e.path}: ${e.message}` : e.message));
  if (result.errors.length > limit) lines.push(`… ${result.errors.length - limit} more`);
  return lines;
}
