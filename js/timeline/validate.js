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

const ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export const CANVAS_SIZES = {
  '16:9': { width: 1920, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
};

export const FPS_VALUES = [24, 25, 30, 50, 60];
export const EASE_VALUES = ['linear', 'easeIn', 'easeOut', 'easeInOut', 'step'];
export const FONT_VALUES = ['sans', 'serif', 'mono', 'condensed'];
export const WEIGHT_VALUES = [300, 400, 500, 600, 700, 800, 900];
export const KEYFRAME_PROPS = ['opacity', 'volume', 'x', 'y', 'scale', 'rotate'];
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
    if (!Object.keys(CANVAS_SIZES).includes(input.canvas.aspect)) {
      fail('canvas.aspect', 'must be "16:9" or "9:16"');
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
          if (!['id', 'kind', 'src', 'name', 'duration'].includes(key)) fail(`${path}.${key}`, 'unknown property');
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
        if (!['id', 'name', 'type', 'muted', 'volume', 'clips'].includes(key)) fail(`${path}.${key}`, 'unknown property');
      }
      checkId(track.id, `${path}.id`, fail);
      if (trackIds.has(track.id)) fail(`${path}.id`, `duplicate track id "${track.id}"`);
      trackIds.add(track.id);
      if (!TRACK_TYPES.includes(track.type)) fail(`${path}.type`, 'must be video, text or audio');
      if (track.name !== undefined && (typeof track.name !== 'string' || track.name.length > 80)) {
        fail(`${path}.name`, 'must be a string of at most 80 characters');
      }
      if (track.muted !== undefined && typeof track.muted !== 'boolean') fail(`${path}.muted`, 'must be a boolean');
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
}

function checkTextClip(clip, path, ctx) {
  const { fail, catalog } = ctx;
  if (typeof clip.text !== 'string' || clip.text.length < 1 || clip.text.length > 500) {
    fail(`${path}.text`, 'must be a string of 1 to 500 characters');
  }
  if (!isObject(clip.style)) {
    fail(`${path}.style`, 'is required and must be an object');
  } else {
    const s = clip.style;
    for (const key of Object.keys(s)) {
      if (!['font', 'size', 'weight', 'color', 'align', 'lineHeight'].includes(key)) fail(`${path}.style.${key}`, 'unknown property');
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
  const allowed = clip.type === 'video'
    ? ['type', 'id', 'start', 'duration', 'opacity', 'transform', 'keyframes', 'transitionIn', 'media', 'trimStart', 'speed', 'fit', 'loop', 'muted']
    : ['type', 'id', 'start', 'duration', 'opacity', 'transform', 'keyframes', 'transitionIn', 'media', 'fit'];
  for (const key of Object.keys(clip)) {
    if (!allowed.includes(key)) fail(`${path}.${key}`, `unknown property on a ${clip.type} clip`);
  }
  if (clip.fit !== undefined && !['cover', 'contain', 'stretch'].includes(clip.fit)) {
    fail(`${path}.fit`, 'must be cover, contain or stretch');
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
  const allowed = ['type', 'id', 'start', 'duration', 'opacity', 'transform', 'keyframes', 'transitionIn', 'media', 'sound', 'volume', 'fadeIn', 'fadeOut'];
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
