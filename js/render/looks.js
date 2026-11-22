/**
 * Filter looks.
 *
 * A look is a named bundle of grade values, curves, colour wheels, HSL bands and
 * (sometimes) an effect. Applying one writes concrete numbers into the clip —
 * there is no hidden "look" state — so the inspector shows exactly what it did,
 * the AI can apply the same ids, and a project saved today renders the same in a
 * browser that has never heard of the preset.
 */

export const LOOKS = [
  {
    id: 'original', name: 'Original', group: 'Basic', swatch: ['#243447', '#3d8bff'],
    grade: null,
  },
  {
    id: 'cinematic', name: 'Cinematic', group: 'Film', swatch: ['#0d3d47', '#e8a15c'],
    grade: { contrast: 0.14, saturation: -0.06, temperature: 0.05, vignette: 0.3, grain: 0.12 },
    curves: { master: [[0, 0.03], [0.25, 0.22], [0.75, 0.8], [1, 0.98]] },
    wheels: { shadows: { x: -0.55, y: 0.3, l: 0 }, highlights: { x: 0.5, y: 0.25, l: 0.04 } },
  },
  {
    id: 'teal-orange', name: 'Teal & orange', group: 'Film', swatch: ['#0b5d6b', '#ff9a3c'],
    grade: { contrast: 0.2, saturation: 0.14, temperature: 0.12, vignette: 0.28 },
    wheels: { shadows: { x: -0.7, y: 0.4, l: -0.02 }, highlights: { x: 0.75, y: 0.3, l: 0.04 } },
  },
  {
    id: 'noir', name: 'Noir', group: 'Film', swatch: ['#0a0a0a', '#e8e8e8'],
    grade: { saturation: -1, contrast: 0.3, grain: 0.38, vignette: 0.42 },
    curves: { master: [[0, 0], [0.2, 0.12], [0.8, 0.9], [1, 1]] },
  },
  {
    id: 'bleach-bypass', name: 'Bleach bypass', group: 'Film', swatch: ['#4a4f52', '#d8c9a8'],
    grade: { saturation: -0.5, contrast: 0.34, fade: 0.14, grain: 0.2, vignette: 0.2 },
    curves: { master: [[0, 0.04], [0.5, 0.55], [1, 0.96]] },
  },
  {
    id: 'warm-film', name: 'Warm film', group: 'Film', swatch: ['#7a4a1e', '#ffd9a0'],
    grade: { temperature: 0.3, contrast: 0.1, grain: 0.22, vignette: 0.24 },
    curves: { r: [[0, 0.02], [0.5, 0.55], [1, 1]], b: [[0, 0], [0.5, 0.45], [1, 0.95]] },
  },
  {
    id: 'cool-film', name: 'Cool film', group: 'Film', swatch: ['#12324f', '#bcd9ff'],
    grade: { temperature: -0.24, contrast: 0.12, grain: 0.18, vignette: 0.22 },
    wheels: { shadows: { x: -0.45, y: 0.2, l: 0 }, highlights: { x: -0.2, y: -0.1, l: 0.03 } },
  },
  {
    id: 'kodak', name: 'Kodak 2383', group: 'Film', swatch: ['#8c3b1e', '#e8d3a2'],
    grade: { temperature: 0.16, saturation: 0.12, contrast: 0.1, grain: 0.14 },
    curves: { r: [[0, 0.03], [0.5, 0.53], [1, 1]], b: [[0, 0.05], [0.5, 0.48], [1, 0.97]] },
  },
  {
    id: 'fuji', name: 'Fuji 3510', group: 'Film', swatch: ['#1c5a3c', '#d8f0d0'],
    grade: { temperature: -0.04, saturation: 0.08, contrast: 0.06 },
    hsl: { greens: { h: -10, s: 0.18, l: 0.02 } },
  },
  {
    id: 'vintage', name: 'Vintage', group: 'Creative', swatch: ['#6b4a2b', '#d9c2a0'],
    grade: { fade: 0.34, saturation: -0.26, temperature: 0.18, grain: 0.3, vignette: 0.36 },
    curves: { master: [[0, 0.1], [0.45, 0.48], [1, 0.94]] },
  },
  {
    id: 'matte', name: 'Matte', group: 'Creative', swatch: ['#3a4450', '#c9b8a8'],
    grade: { fade: 0.46, contrast: -0.08, saturation: -0.08, blacks: 0.24 },
  },
  {
    id: 'punch', name: 'Punch', group: 'Clean', swatch: ['#1b2333', '#ff5252'],
    grade: { contrast: 0.22, saturation: 0.26, clarity: 0.5, vibrance: 0.2 },
  },
  {
    id: 'vivid', name: 'Vivid', group: 'Clean', swatch: ['#2a0f3d', '#ff2fb3'],
    grade: { saturation: 0.4, vibrance: 0.55, contrast: 0.14 },
  },
  {
    id: 'pastel', name: 'Pastel', group: 'Clean', swatch: ['#c9b6d9', '#ffe1e1'],
    grade: { saturation: -0.12, brightness: 0.08, fade: 0.22, temperature: 0.08 },
    curves: { master: [[0, 0.08], [0.5, 0.56], [1, 0.95]] },
  },
  {
    id: 'cyberpunk', name: 'Cyberpunk', group: 'Creative', swatch: ['#0b1f4d', '#ff2fd0'],
    grade: { contrast: 0.2, saturation: 0.16, vignette: 0.3 },
    wheels: { shadows: { x: -0.8, y: -0.2, l: 0 }, highlights: { x: 0.7, y: -0.5, l: 0.03 } },
    hsl: { blues: { h: 14, s: 0.45, l: 0.02 }, magentas: { h: -8, s: 0.5, l: 0.04 } },
  },
  {
    id: 'neon', name: 'Neon', group: 'Creative', swatch: ['#071a2b', '#00ffd0'],
    grade: { vibrance: 0.6, contrast: 0.26, saturation: 0.18 },
    effects: [{ type: 'glow', amount: 0.7, radius: 22, threshold: 0.62 }],
  },
  {
    id: 'infrared', name: 'Infrared', group: 'Creative', swatch: ['#3d0b2b', '#ff6fae'],
    grade: { contrast: 0.18, saturation: 0.5, hue: 120 },
    hsl: { reds: { h: 55, s: 0.3, l: 0.05 }, greens: { h: -55, s: -0.3, l: 0.1 } },
  },
  {
    id: 'sepia', name: 'Sepia', group: 'Retro', swatch: ['#4a3218', '#efd9b0'],
    grade: { contrast: 0.08, vignette: 0.24 },
    effects: [{ type: 'duotone', shadow: '#2b1a0f', highlight: '#ffe6c2', amount: 0.9 }],
  },
  {
    id: 'day-for-night', name: 'Day for night', group: 'Creative', swatch: ['#071427', '#2f4f7a'],
    grade: { brightness: -0.22, temperature: -0.38, saturation: -0.3, shadows: -0.28, contrast: 0.14, vignette: 0.34 },
    wheels: { shadows: { x: -0.7, y: 0.3, l: -0.02 }, highlights: { x: -0.3, y: 0.1, l: 0.02 } },
  },
  {
    id: 'dream', name: 'Dream', group: 'Creative', swatch: ['#2a1f4d', '#ffd9f0'],
    grade: { brightness: 0.06, contrast: -0.06, vibrance: 0.2, fade: 0.16, grain: 0.08 },
    effects: [{ type: 'glow', amount: 0.9, radius: 30, threshold: 0.55 }],
  },
  {
    id: 'vhs', name: 'VHS', group: 'Retro', swatch: ['#1a2a4d', '#7bf1ff'],
    grade: { contrast: 0.06, saturation: 0.1, grain: 0.1 },
    effects: [
      { type: 'vhs', amount: 0.6 },
      { type: 'scanlines', amount: 0.3, spacing: 3 },
    ],
  },
];

export const LOOK_BY_ID = new Map(LOOKS.map((look) => [look.id, look]));
export const LOOK_IDS = LOOKS.map((look) => look.id);
export const LOOK_GROUPS = [...new Set(LOOKS.map((look) => look.group))];

/** The clip patch that applies a look. Unknown ids return null. */
export function lookPatch(id) {
  const look = LOOK_BY_ID.get(id);
  if (!look) return null;
  return {
    grade: look.grade ?? undefined,
    curves: look.curves ?? undefined,
    wheels: look.wheels ?? undefined,
    hsl: look.hsl ?? undefined,
    effects: look.effects ?? undefined,
  };
}

/** Which look is currently applied, or null when the values were hand edited. */
export function activeLook(clip) {
  for (const look of LOOKS) {
    if (look.id === 'original') continue;
    const patch = lookPatch(look.id);
    const same = (a, b) => {
      if (!a && !b) return true;
      if (!a || !b) return false;
      return JSON.stringify(a) === JSON.stringify(b);
    };
    if (same(patch.grade, clip.grade ?? undefined)
      && same(patch.curves, clip.curves ?? undefined)
      && same(patch.wheels, clip.wheels ?? undefined)
      && same(patch.hsl, clip.hsl ?? undefined)
      && same(patch.effects, clip.effects ?? undefined)) {
      return look;
    }
  }
  return null;
}

/** A still-previewable CSS gradient for a look chip. */
export function lookSwatch(look) {
  return `linear-gradient(135deg, ${look.swatch[0]}, ${look.swatch[1]})`;
}
