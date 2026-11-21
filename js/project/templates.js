/**
 * Project creation. Options go in, a timeline that passes validation comes out.
 *
 * There is no template markup: every starting point is built from the same
 * library assets the player and the exporter use, so a new project is editable
 * and exportable the second it exists.
 */

import { CANVAS_SIZES, FPS_VALUES } from '../timeline/validate.js';

export const DURATION_PRESETS = [5000, 8000, 10000, 15000, 20000];

export const BACKGROUNDS = ['#07070B', '#0B0B12', '#101820', '#141014', '#0E1512'];

export const TEMPLATES = [
  {
    id: 'blank',
    name: 'Empty sequence',
    tag: 'Freeform',
    blurb: 'One text track and one audio track, both empty. Build every beat yourself.',
  },
  {
    id: 'titles',
    name: 'Title sequence',
    tag: 'Titles',
    blurb: 'Pop, typewriter and slide-up title cards joined by fades and zooms.',
  },
  {
    id: 'promo',
    name: 'Product promo',
    tag: 'Promo',
    blurb: 'Whip and zoom cuts, a riser into the call to action, sound on every beat.',
  },
  {
    id: 'reel',
    name: 'Social reel',
    tag: 'Social',
    blurb: 'Glitch, shape wipes and stacked type; made for the vertical format.',
  },
];

/* -------------------------------------------------------------------------- */
/* beat recipes                                                               */
/* -------------------------------------------------------------------------- */

const BEATS = {
  titles: [
    {
      text: 'MOTION\nFIRST',
      font: 'condensed',
      weight: 900,
      size: 0.19,
      color: '#F5F2EA',
      lineHeight: 0.94,
      anim: { asset: 'text/pop-in', duration: 520, params: { overshoot: 1.18 } },
    },
    {
      text: 'an editor that\nwrites itself',
      font: 'sans',
      weight: 400,
      size: 0.062,
      color: '#B9B4FF',
      lineHeight: 1.15,
      anim: { asset: 'text/typewriter', duration: 1500, params: { charsPerSecond: 26, cursor: true } },
      transition: { asset: 'transition/fade', duration: 400 },
    },
    {
      text: 'EXPORT\nIN ONE CLICK',
      font: 'condensed',
      weight: 800,
      size: 0.085,
      color: '#F5F2EA',
      lineHeight: 1.05,
      anim: { asset: 'text/slide-up', duration: 650, params: { distance: 0.12, stagger: 60 } },
      transition: { asset: 'transition/zoom', duration: 600, params: { from: 1.6, blur: 8 } },
    },
    {
      text: 'MAKE\nTHE CUT',
      font: 'sans',
      weight: 800,
      size: 0.11,
      color: '#7CFFB2',
      lineHeight: 1.02,
      anim: { asset: 'text/glitch', duration: 800, params: { intensity: 0.6, rgbSplit: 5 } },
      transition: { asset: 'transition/shape-wipe', duration: 500, params: { shape: 'circle', direction: 'left' } },
    },
  ],
  promo: [
    {
      text: 'MAKE IT\nMOVE',
      font: 'condensed',
      weight: 900,
      size: 0.17,
      color: '#FFE9A8',
      lineHeight: 0.95,
      anim: { asset: 'text/pop-in', duration: 520, params: { overshoot: 1.24 } },
    },
    {
      text: 'ONE TIMELINE.\nZERO PLUGINS.',
      font: 'mono',
      weight: 700,
      size: 0.072,
      color: '#7CFFB2',
      lineHeight: 1.1,
      anim: { asset: 'text/typewriter', duration: 1400, params: { charsPerSecond: 34, cursor: true } },
      transition: { asset: 'transition/whip', duration: 420, params: { direction: 'left', blur: 14 } },
    },
    {
      text: 'EXPORT\nIN ONE CLICK',
      font: 'condensed',
      weight: 900,
      size: 0.105,
      color: '#F5F2EA',
      lineHeight: 1.02,
      anim: { asset: 'text/slide-up', duration: 620, params: { distance: 0.14, stagger: 70 } },
      transition: { asset: 'transition/zoom', duration: 560, params: { from: 1.7, blur: 10 } },
    },
    {
      text: 'MOTION',
      font: 'mono',
      weight: 800,
      size: 0.16,
      color: '#FFFFFF',
      lineHeight: 1,
      anim: { asset: 'text/glitch', duration: 900, params: { intensity: 0.75, rgbSplit: 6 } },
      transition: { asset: 'transition/shape-wipe', duration: 500, params: { shape: 'bars', direction: 'right', bars: 8 } },
    },
  ],
  reel: [
    {
      text: 'GLITCH\nMODE',
      font: 'mono',
      weight: 700,
      size: 0.115,
      color: '#7CFFB2',
      lineHeight: 1,
      anim: { asset: 'text/glitch', duration: 900, params: { intensity: 0.7, rgbSplit: 6 } },
    },
    {
      text: 'SWIPE\nUP',
      font: 'condensed',
      weight: 900,
      size: 0.15,
      color: '#FFFFFF',
      lineHeight: 0.92,
      anim: { asset: 'text/slide-up', duration: 600, params: { distance: 0.2, stagger: 90 } },
      transition: { asset: 'transition/whip', duration: 420, params: { direction: 'up', blur: 14 } },
    },
    {
      text: 'PHASE 2',
      font: 'sans',
      weight: 800,
      size: 0.105,
      color: '#FFE9A8',
      lineHeight: 1.1,
      anim: { asset: 'text/pop-in', duration: 460, params: { overshoot: 1.24 } },
      transition: { asset: 'transition/shape-wipe', duration: 500, params: { shape: 'diamond', direction: 'left' } },
    },
    {
      text: 'LINK\nIN BIO',
      font: 'condensed',
      weight: 900,
      size: 0.12,
      color: '#FFFFFF',
      lineHeight: 0.95,
      anim: { asset: 'text/typewriter', duration: 1200, params: { charsPerSecond: 28, cursor: false } },
      transition: { asset: 'transition/fade', duration: 360 },
    },
  ],
};

/* -------------------------------------------------------------------------- */
/* helpers                                                                    */
/* -------------------------------------------------------------------------- */

const clampInt = (value, lo, hi) => Math.min(hi, Math.max(lo, Math.round(value)));

function slug(value) {
  const s = String(value ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 54);
  return s || 'untitled-project';
}

/** Contiguous beat windows; the last one always ends on the project duration. */
function windowsFor(duration) {
  const count = duration < 3000 ? 1 : duration < 7500 ? 2 : duration < 13500 ? 3 : 4;
  const weights = Array.from({ length: count }, (_, i) => (i === 0 ? 1.15 : i === count - 1 ? 1.25 : 1));
  const total = weights.reduce((sum, w) => sum + w, 0);
  let cursor = 0;
  const windows = weights.map((weight) => {
    const start = Math.round(cursor);
    cursor += (duration * weight) / total;
    return { start, end: Math.round(cursor) };
  });
  windows[windows.length - 1].end = duration;
  return windows;
}

function defaultBackground(template) {
  return template === 'reel' ? '#0B0B12' : '#07070B';
}

/* -------------------------------------------------------------------------- */
/* build                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * @param {{name?: string, template?: string, aspect?: string, fps?: number,
 *   duration?: number, background?: string, audio?: boolean}} options
 * @returns {object} a timeline ready for validateProject()
 */
export function buildProject(options = {}) {
  const templateId = TEMPLATES.some((t) => t.id === options.template) ? options.template : 'blank';
  const template = TEMPLATES.find((t) => t.id === templateId);
  const name = String(options.name ?? '').trim().slice(0, 120) || 'Untitled project';
  const aspect = Object.keys(CANVAS_SIZES).includes(options.aspect) ? options.aspect : '16:9';
  const fps = FPS_VALUES.includes(options.fps) ? options.fps : 30;
  const duration = clampInt(options.duration ?? 10000, 500, 600000);
  const background = /^#[0-9a-fA-F]{6}$/.test(options.background ?? '')
    ? String(options.background).toUpperCase()
    : defaultBackground(templateId);
  const audio = options.audio !== false;

  const project = {
    schemaVersion: 1,
    id: slug(name),
    name,
    description: `${template.name} · ${(duration / 1000).toFixed(duration % 1000 === 0 ? 0 : 1)}s ${aspect} sequence created from the New Project dialog.`,
    canvas: { aspect, fps, background },
    duration,
    media: [],
    tracks: [],
  };

  const specs = BEATS[templateId] ?? [];
  const windows = templateId === 'blank' ? [] : windowsFor(duration);
  const sizeScale = aspect === '9:16' ? 0.62 : aspect === '4:5' ? 0.72 : aspect === '1:1' ? 0.82 : 1;
  const textClips = [];

  windows.forEach((window, i) => {
    const spec = specs[i];
    if (!spec) return;

    let transition = null;
    if (i > 0 && spec.transition) {
      const windowLength = window.end - window.start;
      const transitionDuration = Math.round(
        Math.min(spec.transition.duration ?? 400, 2000, Math.max(0, windowLength * 0.4)),
      );
      if (transitionDuration >= 100) {
        transition = {
          asset: spec.transition.asset,
          duration: transitionDuration,
          params: spec.transition.params ? { ...spec.transition.params } : undefined,
        };
        if (!transition.params) delete transition.params;
      }
    }

    const start = window.start - (transition?.duration ?? 0);
    const clipDuration = window.end - start;
    if (clipDuration < 50) return;

    const clip = {
      id: `title-${i + 1}`,
      type: 'text',
      start,
      duration: clipDuration,
      text: spec.text,
      style: {
        font: spec.font,
        size: Number((spec.size * sizeScale).toFixed(4)),
        weight: spec.weight,
        color: spec.color,
        align: 'center',
        lineHeight: spec.lineHeight,
      },
      box: { x: 0.5, y: 0.5, width: 0.86, valign: 'middle' },
      animateIn: {
        asset: spec.anim.asset,
        duration: clampInt(Math.min(spec.anim.duration, clipDuration), 50, 3000),
        params: spec.anim.params ? { ...spec.anim.params } : undefined,
      },
    };
    if (!clip.animateIn.params) delete clip.animateIn.params;
    if (transition) clip.transitionIn = transition;

    if (i === windows.length - 1 && clipDuration > 600) {
      clip.keyframes = {
        scale: [
          { t: 0, v: 1 },
          { t: clipDuration, v: 1.05, ease: 'linear' },
        ],
      };
    }

    textClips.push(clip);
  });

  project.tracks.push({
    id: 'titles',
    type: 'text',
    name: 'Titles',
    clips: textClips,
  });

  const audioClips = [];
  if (audio) {
    windows.forEach((window, i) => {
      const clip = textClips[i];
      if (clip && i > 0 && clip.transitionIn) {
        const start = clip.start;
        const duration = Math.min(700, project.duration - start);
        if (duration >= 120) {
          audioClips.push({
            id: `whoosh-${i}`,
            type: 'audio',
            start,
            duration,
            sound: { asset: 'sfx/whoosh', params: { pitch: Math.min(2.4, 1 + i * 0.08) } },
            volume: 0.62,
            fadeOut: Math.min(200, duration),
          });
        }
      }

      const start = window.start;
      const duration = Math.min(600, project.duration - start);
      if (duration >= 120) {
        audioClips.push({
          id: `hit-${i + 1}`,
          type: 'audio',
          start,
          duration,
          sound: { asset: 'sfx/hit', params: { tone: Math.max(50, 120 - i * 15) } },
          volume: 0.5,
          fadeOut: Math.min(300, duration),
        });
      }
    });

    if (windows.length > 1) {
      const last = windows[windows.length - 1];
      const start = Math.max(0, last.start - Math.min(1200, Math.round((last.end - last.start) * 0.4)));
      const duration = Math.min(3000, project.duration - start);
      if (duration >= 300) {
        audioClips.push({
          id: 'riser-1',
          type: 'audio',
          start,
          duration,
          sound: { asset: 'sfx/riser', params: { from: 180, to: 900 } },
          volume: 0.4,
          fadeOut: 80,
        });
      }
    }
  }

  project.tracks.push({
    id: 'sound',
    type: 'audio',
    name: 'Sound design',
    clips: audioClips,
  });

  return project;
}
