/**
 * Motion presets.
 *
 * Each preset writes ordinary keyframes. Nothing is stored as a "preset" on the
 * clip, so the result can be edited, keyframed further, undone, or produced by an
 * AI call — and the timeline shows the diamonds like any other animation.
 */

const ease = 'easeInOut';

const clampTime = (value, duration) => Math.max(0, Math.min(duration, Math.round(value)));

function points(duration, list) {
  const seen = new Set();
  const frames = [];
  for (const [t, v, easing = ease] of list) {
    const time = clampTime(t * duration, duration);
    if (seen.has(time)) continue;
    seen.add(time);
    frames.push({ t: time, v, ease: easing });
  }
  return frames;
}

export const MOTION_PRESETS = [
  {
    id: 'push-in', name: 'Push in', hint: 'Slow scale up: the workhorse move.',
    build: (d) => ({ scale: points(d, [[0, 1], [1, 1.12]]) }),
  },
  {
    id: 'pull-out', name: 'Pull out', hint: 'Starts close, settles back.',
    build: (d) => ({ scale: points(d, [[0, 1.14], [1, 1]]) }),
  },
  {
    id: 'punch', name: 'Punch in', hint: 'A fast hit on the first beat, then hold.',
    build: (d) => ({ scale: points(d, [[0, 1], [0.18, 1.16, 'easeOut'], [1, 1.16]]) }),
  },
  {
    id: 'drift', name: 'Drift', hint: 'A slow diagonal slide.',
    build: (d) => ({
      x: points(d, [[0, 0], [1, 0.05]]),
      y: points(d, [[0, 0], [1, -0.03]]),
    }),
  },
  {
    id: 'orbit', name: 'Orbit', hint: 'A full circle around the frame.',
    build: (d) => ({
      x: points(d, [[0, 0.04], [0.25, 0], [0.5, -0.04], [0.75, 0], [1, 0.04]]),
      y: points(d, [[0, 0], [0.25, -0.03], [0.5, 0], [0.75, 0.03], [1, 0]]),
    }),
  },
  {
    id: 'float', name: 'Float', hint: 'A gentle bob for stills and logos.',
    build: (d) => ({ y: points(d, [[0, 0], [0.25, -0.025], [0.5, 0], [0.75, 0.025], [1, 0]]) }),
  },
  {
    id: 'shake', name: 'Handheld shake', hint: 'Small jitter, useful under a hit.',
    build: (d) => ({
      x: points(d, [[0, 0], [0.1, 0.012], [0.2, -0.01], [0.3, 0.008], [0.4, -0.012], [0.5, 0.006], [1, 0]]),
      y: points(d, [[0, 0], [0.1, -0.01], [0.2, 0.012], [0.3, -0.008], [0.4, 0.01], [0.5, -0.006], [1, 0]]),
    }),
  },
  {
    id: 'spin', name: 'Spin', hint: 'A full rotation across the clip.',
    build: (d) => ({ rotate: points(d, [[0, 0], [1, 360, 'linear']]) }),
  },
  {
    id: 'pop', name: 'Pop', hint: 'Snaps up past full size, then settles.',
    build: (d) => ({ scale: points(d, [[0, 0.82, 'easeOut'], [0.22, 1.06], [0.5, 1]]) }),
  },
  {
    id: 'slide-in', name: 'Slide in', hint: 'Enters from the left.',
    build: (d) => ({
      x: points(d, [[0, -0.5, 'easeOut'], [0.35, 0], [1, 0]]),
      opacity: points(d, [[0, 0], [0.2, 1]]),
    }),
  },
  {
    id: 'rise-in', name: 'Rise in', hint: 'Comes up from below and fades in.',
    build: (d) => ({
      y: points(d, [[0, 0.18, 'easeOut'], [0.4, 0], [1, 0]]),
      opacity: points(d, [[0, 0], [0.3, 1]]),
    }),
  },
  {
    id: 'bounce', name: 'Bounce', hint: 'Drops in and bounces once.',
    build: (d) => ({ y: points(d, [[0, -0.2, 'easeIn'], [0.35, 0], [0.55, -0.05], [0.75, 0], [1, 0]]) }),
  },
  {
    id: 'whip', name: 'Whip across', hint: 'Leaves in a hurry.',
    build: (d) => ({ x: points(d, [[0, 0], [0.75, 0], [1, 0.9, 'easeIn']]) }),
  },
  {
    id: 'strobe', name: 'Strobe', hint: 'Blinking opacity — use sparingly.',
    build: (d) => ({ opacity: points(d, [[0, 1], [0.15, 0.15], [0.3, 1], [0.45, 0.15], [0.6, 1], [1, 1]]) }),
  },
  {
    id: 'breathe', name: 'Breathe', hint: 'A slow in-and-out scale.',
    build: (d) => ({ scale: points(d, [[0, 1], [0.5, 1.05], [1, 1]]) }),
  },
];

export const MOTION_BY_ID = new Map(MOTION_PRESETS.map((preset) => [preset.id, preset]));
export const MOTION_IDS = MOTION_PRESETS.map((preset) => preset.id);

/**
 * Keyframes for a preset at this clip's length. Returns a partial keyframe
 * object ready to merge over the clip's existing animation.
 */
export function motionKeyframes(id, duration) {
  const preset = MOTION_BY_ID.get(id);
  if (!preset) return null;
  const length = Math.max(100, Math.round(duration));
  return preset.build(length);
}

/** Merge a preset over existing keyframes without touching other properties. */
export function applyMotion(id, keyframes, duration) {
  const built = motionKeyframes(id, duration);
  if (!built) return null;
  return { ...(keyframes ?? {}), ...built };
}
