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
  {
    id: 'directionalBlur', name: 'Directional blur', group: 'Blur & sharpen', shader: 24,
    hint: 'Smears along one angle. Animate the angle for a whip pan.',
    params: [num('length', 'Length', 0, 40, 1, 12), num('angle', 'Angle', -180, 180, 1, 0)],
  },
  {
    id: 'radialBlur', name: 'Radial blur', group: 'Blur & sharpen', shader: 25,
    hint: 'Streaks outward from a point. A zoom or impact blur.',
    params: [num('amount', 'Amount', 0, 1, 0.01, 0.3), num('centerX', 'Centre X', 0, 1, 0.01, 0.5), num('centerY', 'Centre Y', 0, 1, 0.01, 0.5)],
  },
  {
    id: 'autoLevels', name: 'Auto levels', group: 'Colour', shader: 26,
    hint: 'Stretches the tonal range without clipping the extremes.',
    params: [num('amount', 'Amount', 0, 1, 0.01, 0.65)],
  },
  {
    id: 'brightnessContrast', name: 'Brightness & contrast', group: 'Colour', shader: 27,
    hint: 'The blunt instrument: lift, punch and pull the colour out.',
    params: [num('brightness', 'Brightness', -1, 1, 0.01, 0), num('contrast', 'Contrast', -1, 1, 0.01, 0.2), num('saturation', 'Saturation', -1, 1, 0.01, 0)],
  },
  {
    id: 'exposure', name: 'Exposure', group: 'Colour', shader: 28,
    hint: 'Stops of light, in the linear sense rather than a brightness offset.',
    params: [num('stops', 'Stops', -3, 3, 0.05, 0.3)],
  },
  {
    id: 'blackWhite', name: 'Black & white', group: 'Colour', shader: 29,
    hint: 'Luma-weighted monochrome. Add grain after it for a film still.',
    params: [num('amount', 'Amount', 0, 1, 0.01, 1)],
  },
  {
    id: 'tint', name: 'Tint', group: 'Colour', shader: 30,
    hint: 'Pushes the whole frame toward one hue while keeping contrast.',
    params: [color('color', 'Colour', '#4C7DFF'), num('amount', 'Amount', 0, 1, 0.01, 0.5)],
  },
  {
    id: 'gradientRamp', name: 'Gradient ramp', group: 'Generate', shader: 31,
    hint: 'A two-colour ramp across the frame, blended over the image.',
    params: [color('colorA', 'Start', '#0B1026'), color('colorB', 'End', '#FF7A45'), num('angle', 'Angle', -180, 180, 1, 0)],
  },
  {
    id: 'fill', name: 'Fill', group: 'Generate', shader: 32,
    hint: 'A flat colour wash. Pair with a mask or Blend for a graphic card.',
    params: [color('color', 'Colour', '#FF7A45'), num('opacity', 'Opacity', 0, 1, 0.01, 0.5)],
  },
  {
    id: 'grid', name: 'Grid', group: 'Generate', shader: 33,
    hint: 'A clean pixel grid for tech boards and alignment checks.',
    params: [num('size', 'Cell size', 8, 160, 1, 48), num('thickness', 'Line', 1, 8, 0.5, 1.5), color('color', 'Colour', '#9BD1FF')],
  },
  {
    id: 'lensFlare', name: 'Lens flare', group: 'Light', shader: 34,
    hint: 'A soft bloom and anamorphic streak from the centre.',
    params: [color('color', 'Colour', '#FFD6A0'), num('intensity', 'Intensity', 0, 2, 0.05, 0.8), num('size', 'Size', 0.05, 1, 0.01, 0.35)],
  },
  {
    id: 'motionTile', name: 'Motion tile', group: 'Distort', shader: 35,
    hint: 'Tiles a scaled copy across the frame. Offset animates the pattern.',
    params: [num('scale', 'Scale', 0.1, 2, 0.01, 0.7), num('offsetX', 'Offset X', -1, 1, 0.01, 0), num('offsetY', 'Offset Y', -1, 1, 0.01, 0)],
  },
  {
    id: 'cartoon', name: 'Cartoon', group: 'Stylize', shader: 36,
    hint: 'Flat colour bands with dark edges. A cheap cel look.',
    params: [num('levels', 'Levels', 2, 16, 1, 6), num('edge', 'Edges', 0, 1, 0.01, 0.45)],
  },
  {
    id: 'lumaKey', name: 'Luma key', group: 'Keying', shader: 37,
    hint: 'Cuts the frame by brightness, keeping the part above the threshold.',
    params: [num('threshold', 'Threshold', 0, 1, 0.01, 0.2), num('softness', 'Softness', 0, 0.5, 0.01, 0.1)],
  },
  {
    id: 'linearWipe', name: 'Linear wipe', group: 'Transition', shader: 38,
    hint: 'A straight soft wipe. Animate progress from 0 to 1.',
    params: [num('progress', 'Progress', 0, 1, 0.01, 0.5), num('angle', 'Angle', -180, 180, 1, 0), num('feather', 'Feather', 0, 0.4, 0.01, 0.08)],
  },
  {
    id: 'blockDissolve', name: 'Block dissolve', group: 'Transition', shader: 39,
    hint: 'Random blocks appear as progress rises. A digital reveal.',
    params: [num('progress', 'Progress', 0, 1, 0.01, 0.5), num('blocks', 'Blocks', 4, 80, 1, 28)],
  },
  {
    id: 'dropShadow', name: 'Drop shadow', group: 'Perspective', shader: 40,
    hint: 'An offset, blurred shadow behind the layer alpha.',
    params: [color('color', 'Colour', '#000000'), num('distance', 'Distance', 0, 60, 1, 14), num('angle', 'Angle', -180, 180, 1, 135), num('blur', 'Blur', 0, 20, 0.5, 4)],
  },
  {
    id: 'particleField', name: 'Particle field', group: 'Simulation', shader: 41,
    hint: 'Deterministic drifting particles, no simulation state to reset.',
    params: [num('density', 'Density', 0, 1, 0.01, 0.35), num('size', 'Size', 1, 24, 0.5, 4), num('speed', 'Speed', 0, 3, 0.05, 0.6), color('color', 'Colour', '#FFE6A6')],
  },
  {
    id: 'polar', name: 'Polar coordinates', group: 'Distort', shader: 42,
    hint: 'Blends the frame into a circular polar projection.',
    params: [num('amount', 'Amount', 0, 1, 0.01, 0.5)],
  },
  {
    id: 'magnify', name: 'Magnify', group: 'Distort', shader: 43,
    hint: 'A clean glass lens over the centre of the frame.',
    params: [num('amount', 'Amount', 0, 1, 0.01, 0.4), num('radius', 'Radius', 0.05, 1, 0.01, 0.45)],
  },
  {
    id: 'echo', name: 'Echo', group: 'Time', shader: 44,
    hint: 'Four decaying ghosts trail behind the frame along one angle.',
    params: [num('offset', 'Offset', 0, 40, 1, 10), num('decay', 'Decay', 0, 0.9, 0.01, 0.45), num('angle', 'Angle', -180, 180, 1, 0)],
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
    case 'directionalBlur': p[0] = value.length; p[1] = value.angle; break;
    case 'radialBlur': p[0] = value.amount; p[1] = value.centerX; p[2] = value.centerY; break;
    case 'autoLevels': p[0] = value.amount; break;
    case 'brightnessContrast': p[0] = value.brightness; p[1] = value.contrast; p[2] = value.saturation; break;
    case 'exposure': p[0] = value.stops; break;
    case 'blackWhite': p[0] = value.amount; break;
    case 'tint': {
      const [r, g, b] = rgb(value.color);
      p[0] = value.amount;
      q[0] = r; q[1] = g; q[2] = b;
      break;
    }
    case 'gradientRamp': {
      const [ar, ag, ab] = rgb(value.colorA);
      const [br, bg, bb] = rgb(value.colorB);
      p[0] = ar; p[1] = ag; p[2] = ab; p[3] = value.angle;
      q[0] = br; q[1] = bg; q[2] = bb;
      break;
    }
    case 'fill': {
      const [r, g, b] = rgb(value.color);
      p[0] = value.opacity;
      q[0] = r; q[1] = g; q[2] = b;
      break;
    }
    case 'grid': {
      const [r, g, b] = rgb(value.color);
      p[0] = value.size; p[1] = value.thickness;
      q[0] = r; q[1] = g; q[2] = b;
      break;
    }
    case 'lensFlare': {
      const [r, g, b] = rgb(value.color);
      p[0] = value.intensity; p[1] = value.size;
      q[0] = r; q[1] = g; q[2] = b;
      break;
    }
    case 'motionTile': p[0] = value.scale; p[1] = value.offsetX; p[2] = value.offsetY; break;
    case 'cartoon': p[0] = value.levels; p[1] = value.edge; break;
    case 'lumaKey': p[0] = value.threshold; p[1] = value.softness; break;
    case 'linearWipe': p[0] = value.progress; p[1] = value.angle; p[2] = value.feather; break;
    case 'blockDissolve': p[0] = value.progress; p[1] = value.blocks; break;
    case 'dropShadow': {
      const [r, g, b] = rgb(value.color);
      p[0] = value.distance; p[1] = value.angle; p[2] = value.blur;
      q[0] = r; q[1] = g; q[2] = b;
      break;
    }
    case 'particleField': {
      const [r, g, b] = rgb(value.color);
      p[0] = value.density; p[1] = value.size; p[2] = value.speed;
      q[0] = r; q[1] = g; q[2] = b;
      break;
    }
    case 'polar': p[0] = value.amount; break;
    case 'magnify': p[0] = value.amount; p[1] = value.radius; break;
    case 'echo': p[0] = value.offset; p[1] = value.decay; p[2] = value.angle; break;
    default: break;
  }
  return { shader: spec.shader, p, q, mix };
}
