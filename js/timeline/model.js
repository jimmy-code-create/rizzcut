/**
 * Compiled timeline: validation turns raw JSON into this model, and every
 * renderer/audio module reads only from here.
 *
 * Times stay in milliseconds. Geometry stays normalized until a module turns it
 * into pixels with the project's width and height.
 */

import { CANVAS_SIZES } from './validate.js';

export const EASES = {
  linear: (p) => p,
  easeIn: (p) => p * p * p,
  easeOut: (p) => 1 - (1 - p) ** 3,
  easeInOut: (p) => (p < 0.5 ? 4 * p * p * p : 1 - ((-2 * p + 2) ** 3) / 2),
  step: () => 0,
};

export const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

/** Library reference -> preset name, resolved parameters, and the declared window. */
function resolveAsset(config, library, category) {
  const asset = library?.get(config.asset) ?? null;
  const defaults = {};
  for (const param of asset?.params ?? []) defaults[param.key] = param.default;
  return {
    id: config.asset,
    preset: String(config.asset).split('/').pop(),
    category,
    duration: config.duration,
    params: { ...defaults, ...(config.params ?? {}) },
    explicit: new Set(Object.keys(config.params ?? {})),
    asset,
  };
}

function decorateClip(clip, track, library) {
  const decorated = {
    ...clip,
    trackId: track.id,
    end: clip.start + clip.duration,
    transition: null,
    textIn: null,
    textOut: null,
    sound: null,
  };
  if (clip.transitionIn) decorated.transition = resolveAsset(clip.transitionIn, library, 'transition');
  if (clip.animateIn) decorated.textIn = resolveAsset(clip.animateIn, library, 'text-animation');
  if (clip.animateOut) decorated.textOut = resolveAsset(clip.animateOut, library, 'text-animation');
  if (clip.sound) {
    decorated.sound = resolveAsset(
      { asset: clip.sound.asset, params: clip.sound.params, duration: clip.duration },
      library,
      'sfx',
    );
  }
  return decorated;
}

/** @param {object} project raw (already validated) timeline JSON */
export function compileProject(project, library = null) {
  const size = CANVAS_SIZES[project.canvas.aspect];
  const tracks = project.tracks.map((track, index) => ({
    id: track.id,
    name: track.name ?? track.id,
    type: track.type,
    muted: Boolean(track.muted),
    hidden: Boolean(track.hidden),
    locked: Boolean(track.locked),
    solo: Boolean(track.solo),
    volume: track.volume ?? 1,
    index,
    clips: track.clips
      .map((clip) => decorateClip(clip, track, library))
      .sort((a, b) => a.start - b.start),
  }));

  return {
    project,
    library,
    width: size.width,
    height: size.height,
    aspect: project.canvas.aspect,
    fps: project.canvas.fps,
    duration: project.duration,
    background: project.canvas.background,
    tracks,
    visualTracks: tracks.filter((t) => t.type !== 'audio'),
    audioTracks: tracks.filter((t) => t.type === 'audio'),
    mediaById: new Map((project.media ?? []).map((m) => [m.id, m])),
  };
}

/* -------------------------------------------------------------------------- */
/* sampling                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Value of a keyframe list at `t` ms from the clip start. Before the first
 * keyframe and after the last, the nearest value holds. `ease` on a keyframe
 * shapes the segment that starts at it.
 */
export function sampleKeyframes(list, t, fallback) {
  if (!Array.isArray(list) || list.length === 0) return fallback;
  if (t <= list[0].t) return list[0].v;
  const last = list[list.length - 1];
  if (t >= last.t) return last.v;

  for (let i = 0; i < list.length - 1; i += 1) {
    const a = list[i];
    const b = list[i + 1];
    if (t < a.t || t > b.t) continue;
    const span = b.t - a.t;
    if (span <= 0) return b.v;
    const p = (t - a.t) / span;
    const ease = EASES[a.ease] ?? EASES.linear;
    return a.v + (b.v - a.v) * ease(p);
  }
  return last.v;
}

/** opacity, x, y, scale, rotate and volume for a clip at `localMs` from its start. */
export function sampleClipProps(clip, localMs) {
  const kf = clip.keyframes ?? {};
  const transform = clip.transform ?? {};
  return {
    opacity: clamp(sampleKeyframes(kf.opacity, localMs, clip.opacity ?? 1), 0, 1),
    x: sampleKeyframes(kf.x, localMs, transform.x ?? 0),
    y: sampleKeyframes(kf.y, localMs, transform.y ?? 0),
    scale: Math.max(0.001, sampleKeyframes(kf.scale, localMs, transform.scale ?? 1)),
    rotate: sampleKeyframes(kf.rotate, localMs, transform.rotate ?? 0),
    volume: clamp(sampleKeyframes(kf.volume, localMs, clip.volume ?? 1), 0, 2),
  };
}

/** Playback rate of a video clip at `localMs`, including a speed ramp. */
export function clipSpeedAt(clip, localMs) {
  const base = clip.speed ?? 1;
  const list = clip.keyframes?.speed;
  if (!Array.isArray(list) || list.length === 0) return base;
  return clamp(sampleKeyframes(list, localMs, base), 0.1, 8);
}

/**
 * How far into the source a clip has advanced at `localMs`, in ms. A constant
 * speed is a single multiplication; a speed ramp is integrated in 20 ms steps so
 * a 2x-then-0.5x curve still lands on the same frame every time it is asked.
 * The total is cached on the compiled clip, which is rebuilt whenever the JSON
 * changes.
 */
export function sourceOffsetAt(clip, localMs) {
  const local = clamp(localMs, 0, clip.duration);
  const list = clip.keyframes?.speed;
  if (!Array.isArray(list) || list.length === 0) return local * (clip.speed ?? 1);

  const step = 20;
  let advanced = 0;
  for (let t = 0; t < local; t += step) {
    const span = Math.min(step, local - t);
    advanced += clipSpeedAt(clip, t + span / 2) * span;
  }
  return advanced;
}

function totalSourceOffset(clip) {
  if (clip._sourceOffset === undefined) clip._sourceOffset = sourceOffsetAt(clip, clip.duration);
  return clip._sourceOffset;
}

/**
 * Source position (ms from the start of the file) for a video clip at `localMs`.
 * Handles trim, speed ramps, reverse and freeze in one place so the renderer,
 * the poster frame and the exporter can never disagree.
 */
export function sourceTimeAt(clip, localMs) {
  const trim = clip.trimStart ?? 0;
  if (clip.freeze) return trim;
  const offset = sourceOffsetAt(clip, clamp(localMs, 0, clip.duration));
  const advanced = clip.reverse ? totalSourceOffset(clip) - offset : offset;
  return trim + advanced;
}

/** Clips live at time `t` (start inclusive, end exclusive). */
export function clipsAt(track, t) {
  return track.clips.filter((clip) => t >= clip.start && t < clip.end);
}

/**
 * The transition running at time `t` on this track, if any.
 * Returns { clip, from, p, spec } where `from` is the outgoing clip or null when
 * the transition plays against the canvas background.
 */
export function transitionAt(track, t) {
  for (let i = 0; i < track.clips.length; i += 1) {
    const clip = track.clips[i];
    const spec = clip.transition;
    if (!spec) continue;
    if (t < clip.start || t >= clip.start + spec.duration) continue;
    const previous = i > 0 && track.clips[i - 1].end > clip.start ? track.clips[i - 1] : null;
    return {
      clip,
      from: previous,
      p: clamp((t - clip.start) / spec.duration, 0, 1),
      spec,
    };
  }
  return null;
}

/** True when the clip is visible at `t` and has at least one pixel of opacity. */
export function isVisible(clip, t) {
  return t >= clip.start && t < clip.end;
}
