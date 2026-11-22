/**
 * The effect vocabulary.
 *
 * One table is the source of truth for three consumers: the validator (which
 * rejects unknown effects and out-of-range parameters), the inspector (which
 * builds a slider per parameter) and the AI operations (which accept an effect
 * by id). It is pure data so it can be imported under Node by the self-test.
 *
 * Every effect is drawn by the WebGL pipeline in `gl-effects.js`, which switches
 * on `shader` — the numeric index below. Append new effects at the end and never
 * renumber an existing one, or saved projects would render differently.
 */

const num = (key, label, min, max, step, value) => ({ key, label, type: 'number', min, max, step, default: value });
const color = (key, label, value) => ({ key, label, type: 'color', default: value });
const pick = (key, label, options, value) => ({ key, label, type: 'enum', options, default: value });

export const EFFECTS = [
  {
    id: 'blur', name: 'Gaussian blur', group: 'Blur & sharpen', shader: 0,
    hint: 'A soft focus. Cheap, and the base of half the other effects.',
    params: [num('radius', 'Radius', 0, 40, 1, 10)],
  },
  {
    id: 'sharpen', name: 'Sharpen', group: 'Blur & sharpen', shader: 1,
    hint: 'Crisps edges. Keep it under 1 or skin starts to sparkle.',
    params: [num('amount', 'Amount', 0, 2, 0.05, 0.6)],
  },
  {
    id: 'clarity', name: 'Clarity', group: 'Blur & sharpen', shader: 2,
    hint: 'Local contrast: micro-contrast without lifting the whole image.',
    params: [num('amount', 'Amount', 0, 2, 0.05, 0.8), num('radius', 'Radius', 1, 40, 1, 12)],
  },
  {
    id: 'glow', name: 'Glow', group: 'Light', shader: 3,
    hint: 'Bloom the highlights. The quickest way to make a title feel lit.',
    params: [num('amount', 'Amount', 0, 2, 0.05, 0.8), num('radius', 'Radius', 0, 40, 1, 16), num('threshold', 'Threshold', 0, 1, 0.01, 0.65)],
  },
  {
    id: 'lightLeak', name: 'Light leak', group: 'Light', shader: 4,
    hint: 'A warm streak from one corner, like light on the lens.',
    params: [color('color', 'Colour', '#FF9A3C'), num('angle', 'Angle', -180, 180, 1, 35), num('amount', 'Amount', 0, 1, 0.01, 0.35)],
  },
  {
    id: 'vignette', name: 'Vignette', group: 'Light', shader: 5,
    hint: 'Darkens the edges to pull the eye to the middle.',
    params: [num('amount', 'Amount', 0, 1, 0.01, 0.4), num('radius', 'Radius', 0.1, 1.5, 0.01, 0.75), num('softness', 'Softness', 0.05, 1, 0.01, 0.5)],
  },
  {
    id: 'grain', name: 'Film grain', group: 'Film', shader: 6,
    hint: 'Deterministic grain: the same frame always renders the same pixels.',
    params: [num('amount', 'Amount', 0, 1, 0.01, 0.25), num('size', 'Size', 1, 6, 0.1, 1.4)],
  },
  {
    id: 'posterize', name: 'Posterize', group: 'Stylize', shader: 7,
    hint: 'Reduces the gradient to a handful of flat levels.',
    params: [num('levels', 'Levels', 2, 32, 1, 6)],
  },
  {
    id: 'threshold', name: 'Threshold', group: 'Stylize', shader: 8,
    hint: 'Two-tone: everything above the level goes white.',
    params: [num('level', 'Level', 0, 1, 0.01, 0.5)],
  },
  {
    id: 'invert', name: 'Invert', group: 'Stylize', shader: 9,
    hint: 'A negative. Useful to check a mask or build a flash frame.',
    params: [num('amount', 'Amount', 0, 1, 0.01, 1)],
  },
  {
    id: 'duotone', name: 'Duotone', group: 'Colour FX', shader: 10,
    hint: 'Maps luminance between two colours: the classic poster look.',
    params: [color('shadow', 'Shadow', '#0B1E3A'), color('highlight', 'Highlight', '#FFD9A0'), num('amount', 'Amount', 0, 1, 0.01, 1)],
  },
  {
    id: 'edges', name: 'Edge detect', group: 'Stylize', shader: 11,
    hint: 'Sobel edges. Pairs with Blend: Screen for a wireframe.',
    params: [num('amount', 'Amount', 0, 1, 0.01, 1)],
  },
  {
    id: 'emboss', name: 'Emboss', group: 'Stylize', shader: 12,
    hint: 'A grey relief of the frame.',
    params: [num('amount', 'Amount', 0, 1, 0.01, 1)],
  },
  {
    id: 'halftone', name: 'Halftone', group: 'Stylize', shader: 13,
    hint: 'Print dots sized by luminance.',
    params: [num('size', 'Dot size', 2, 20, 0.5, 6), num('angle', 'Angle', -180, 180, 1, 15)],
  },
  {
    id: 'pixelate', name: 'Pixelate', group: 'Stylize', shader: 14,
    hint: 'Blocks the frame. Animate the size for a reveal.',
    params: [num('size', 'Block', 2, 80, 1, 12)],
  },
  {
    id: 'chromatic', name: 'Chromatic aberration', group: 'Distort', shader: 15,
    hint: 'Splits red and blue, the way a cheap lens does at the edges.',
    params: [num('amount', 'Amount', 0, 20, 0.1, 4), num('angle', 'Angle', -180, 180, 1, 0)],
  },
  {
    id: 'kaleidoscope', name: 'Kaleidoscope', group: 'Distort', shader: 16,
    hint: 'Mirrors wedges of the frame around the centre.',
    params: [num('segments', 'Segments', 3, 16, 1, 6), num('rotate', 'Rotate', -180, 180, 1, 0)],
  },
  {
    id: 'mirror', name: 'Mirror', group: 'Distort', shader: 17,
    hint: 'Reflects one half over the other, or all four quadrants.',
    params: [pick('mode', 'Mode', [['horizontal', 'Horizontal'], ['vertical', 'Vertical'], ['quad', 'Four-way']], 'horizontal')],
  },
  {
    id: 'twirl', name: 'Twirl', group: 'Distort', shader: 18,
    hint: 'Swirls the middle of the frame.',
    params: [num('angle', 'Angle', -720, 720, 1, 240), num('radius', 'Radius', 0.1, 1, 0.01, 0.6)],
  },
  {
    id: 'bulge', name: 'Bulge / pinch', group: 'Distort', shader: 19,
    hint: 'Pushes the centre out (positive) or in (negative).',
    params: [num('amount', 'Amount', -1, 1, 0.01, 0.4), num('radius', 'Radius', 0.1, 1, 0.01, 0.5)],
  },
  {
    id: 'wave', name: 'Wave', group: 'Distort', shader: 20,
    hint: 'A travelling ripple. Speed 0 freezes it.',
    params: [num('amplitude', 'Amplitude', 0, 0.2, 0.001, 0.02), num('frequency', 'Frequency', 1, 40, 1, 8), num('speed', 'Speed', 0, 4, 0.05, 1)],
  },
  {
    id: 'glitch', name: 'Glitch', group: 'Retro', shader: 21,
    hint: 'Slice displacement and RGB split, stepped at 8 fps.',
    params: [num('amount', 'Amount', 0, 1, 0.01, 0.4), num('speed', 'Speed', 0, 4, 0.05, 1), num('slices', 'Slices', 2, 40, 1, 12)],
  },
  {
    id: 'vhs', name: 'VHS', group: 'Retro', shader: 22,
    hint: 'Wobble, chroma bleed, scanlines and noise, in one pass.',
    params: [num('amount', 'Amount', 0, 1, 0.01, 0.5)],
  },
  {
    id: 'scanlines', name: 'Scanlines', group: 'Retro', shader: 23,
    hint: 'CRT lines over the frame.',
    params: [num('amount', 'Amount', 0, 1, 0.01, 0.4), num('spacing', 'Spacing', 2, 16, 1, 4)],
  },
];

export const EFFECT_BY_ID = new Map(EFFECTS.map((effect) => [effect.id, effect]));
export const EFFECT_TYPES = EFFECTS.map((effect) => effect.id);
export const EFFECT_GROUPS = [...new Set(EFFECTS.map((effect) => effect.group))];
export const MAX_EFFECTS = 8;

/** Short one-liner used by the AI contract and the inspector. */
export function describeEffect(effect) {
  const params = effect.params.map((param) => `${param.key} ${param.default}`).join(', ');
  return `${effect.name} — ${params}`;
}

export function effectDefaults(type) {
  const spec = EFFECT_BY_ID.get(type);
  if (!spec) return null;
  const values = {};
  for (const param of spec.params) values[param.key] = param.default;
  return values;
}

export function isEffectType(type) {
  return EFFECT_BY_ID.has(type);
}

/**
 * Validate one effect object. Returns a list of { path, message } relative to
 * the effect, so the caller can prefix its own path.
 */
export function checkEffect(effect) {
  const problems = [];
  if (typeof effect !== 'object' || effect === null || Array.isArray(effect)) {
    return [{ path: '', message: 'must be an object' }];
  }
  const spec = EFFECT_BY_ID.get(effect.type);
  if (!spec) {
    return [{ path: '.type', message: `unknown effect (allowed: ${EFFECT_TYPES.join(', ')})` }];
  }
  const declared = new Set(['type', 'mix', ...spec.params.map((param) => param.key)]);
  for (const key of Object.keys(effect)) {
    if (!declared.has(key)) problems.push({ path: `.${key}`, message: `unknown property for a "${effect.type}" effect` });
  }
  if (effect.mix !== undefined) {
    if (typeof effect.mix !== 'number' || !Number.isFinite(effect.mix) || effect.mix < 0 || effect.mix > 1) {
      problems.push({ path: '.mix', message: 'must be a number between 0 and 1' });
    }
  }
  for (const param of spec.params) {
    const value = effect[param.key];
    if (value === undefined) continue;
    if (param.type === 'color') {
      if (typeof value !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(value)) {
        problems.push({ path: `.${param.key}`, message: 'must be a hex colour like "#FF9A3C"' });
      }
    } else if (param.type === 'enum') {
      const allowed = param.options.map(([id]) => id);
      if (!allowed.includes(value)) problems.push({ path: `.${param.key}`, message: `must be one of ${allowed.join(', ')}` });
    } else {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        problems.push({ path: `.${param.key}`, message: 'must be a number' });
      } else if (value < param.min || value > param.max) {
        problems.push({ path: `.${param.key}`, message: `must be between ${param.min} and ${param.max}` });
      }
    }
  }
  return problems;
}

/** Fill in defaults so the renderer and the inspector agree on every value. */
export function resolveEffect(effect) {
  const defaults = effectDefaults(effect.type) ?? {};
  return { ...defaults, ...effect };
}

/**
 * Pack an effect into the uniforms the shader reads. `p` and `q` are vec4s;
 * colour parameters go through the same hex parser the rest of the renderer
 * uses, but this module stays DOM-free.
 */
export function packEffect(effect) {
  const spec = EFFECT_BY_ID.get(effect.type);
  if (!spec) return null;
  const value = resolveEffect(effect);
  const mix = value.mix ?? 1;
  const p = [0, 0, 0, 0];
  const q = [0, 0, 0, 0];

  const rgb = (hex) => {
    const raw = String(hex ?? '#000000').replace('#', '');
    return [
      (parseInt(raw.slice(0, 2), 16) || 0) / 255,
      (parseInt(raw.slice(2, 4), 16) || 0) / 255,
      (parseInt(raw.slice(4, 6), 16) || 0) / 255,
    ];
  };

  switch (effect.type) {
    case 'blur': p[0] = value.radius; break;
    case 'sharpen': p[0] = value.amount; break;
    case 'clarity': p[0] = value.amount; p[1] = value.radius; break;
    case 'glow': p[0] = value.amount; p[1] = value.radius; p[2] = value.threshold; break;
    case 'lightLeak': {
      const [r, g, b] = rgb(value.color);
      p[0] = value.amount; p[1] = value.angle;
      q[0] = r; q[1] = g; q[2] = b;
      break;
    }
    case 'vignette': p[0] = value.amount; p[1] = value.radius; p[2] = value.softness; break;
    case 'grain': p[0] = value.amount; p[1] = value.size; break;
    case 'posterize': p[0] = value.levels; break;
    case 'threshold': p[0] = value.level; break;
    case 'invert': p[0] = value.amount; break;
    case 'duotone': {
      const [sr, sg, sb] = rgb(value.shadow);
      const [hr, hg, hb] = rgb(value.highlight);
      p[0] = sr; p[1] = sg; p[2] = sb; p[3] = value.amount;
      q[0] = hr; q[1] = hg; q[2] = hb;
      break;
    }
    case 'edges': p[0] = value.amount; break;
    case 'emboss': p[0] = value.amount; break;
    case 'halftone': p[0] = value.size; p[1] = value.angle; break;
    case 'pixelate': p[0] = value.size; break;
    case 'chromatic': p[0] = value.amount; p[1] = value.angle; break;
    case 'kaleidoscope': p[0] = value.segments; p[1] = value.rotate; break;
    case 'mirror': p[0] = { horizontal: 0, vertical: 1, quad: 2 }[value.mode] ?? 0; break;
    case 'twirl': p[0] = value.angle; p[1] = value.radius; break;
    case 'bulge': p[0] = value.amount; p[1] = value.radius; break;
    case 'wave': p[0] = value.amplitude; p[1] = value.frequency; p[2] = value.speed; break;
    case 'glitch': p[0] = value.amount; p[1] = value.speed; p[2] = value.slices; break;
    case 'vhs': p[0] = value.amount; break;
    case 'scanlines': p[0] = value.amount; p[1] = value.spacing; break;
    default: break;
  }
  return { shader: spec.shader, p, q, mix };
}
