/**
 * Colour science for the grade.
 *
 * The whole grade — exposure, white balance, tone controls, vibrance, hue,
 * curves, colour wheels and per-band HSL — is folded into one 33³ 3D LUT. The
 * shader then needs a single texture lookup chain per pixel, which is what makes
 * full-resolution grading playable, and the same LUT drives the export.
 *
 * Pure module (no DOM) so tools/selftest.mjs can assert the curve and wheel maths
 * without a browser.
 */

import { EFFECT_BY_ID } from './effect-catalog.js';

export const CURVE_CHANNELS = ['master', 'r', 'g', 'b'];

export const HSL_BANDS = ['reds', 'yellows', 'greens', 'cyans', 'blues', 'magentas'];
export const HSL_CENTERS = { reds: 0, yellows: 60, greens: 120, cyans: 180, blues: 240, magentas: 300 };

export const LUT_SIZE = 33;

const clamp01 = (value) => Math.min(1, Math.max(0, value));
const mix = (a, b, t) => a + (b - a) * t;

export function smoothstep(edge0, edge1, x) {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function hexToRgbUnit(hex) {
  const raw = String(hex ?? '#000000').replace('#', '');
  return [
    (parseInt(raw.slice(0, 2), 16) || 0) / 255,
    (parseInt(raw.slice(2, 4), 16) || 0) / 255,
    (parseInt(raw.slice(4, 6), 16) || 0) / 255,
  ];
}

export function rgbToHsl(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return [h, s, l];
}

export function hslToRgb(h, s, l) {
  if (s === 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue = (t) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return [hue(h + 1 / 3), hue(h), hue(h - 1 / 3)];
}

const LUMA = [0.2126, 0.7152, 0.0722];
const luma = (r, g, b) => r * LUMA[0] + g * LUMA[1] + b * LUMA[2];

/* -------------------------------------------------------------------------- */
/* curves                                                                     */
/* -------------------------------------------------------------------------- */

/** A 256-entry table for one curve channel. Points are [x, y] in 0..1. */
export function curveTable(points) {
  const table = new Float32Array(256);
  const list = [...(points ?? [])]
    .filter((point) => Array.isArray(point) && point.length === 2 && Number.isFinite(point[0]) && Number.isFinite(point[1]))
    .map(([x, y]) => [clamp01(x), clamp01(y)])
    .sort((a, b) => a[0] - b[0]);

  if (!list.length) {
    for (let i = 0; i < 256; i += 1) table[i] = i / 255;
    return table;
  }
  if (list[0][0] > 0) list.unshift([0, list[0][1]]);
  if (list[list.length - 1][0] < 1) list.push([1, list[list.length - 1][1]]);

  let segment = 0;
  for (let i = 0; i < 256; i += 1) {
    const x = i / 255;
    while (segment < list.length - 2 && x > list[segment + 1][0]) segment += 1;
    const [x0, y0] = list[segment];
    const [x1, y1] = list[segment + 1] ?? list[segment];
    table[i] = x1 === x0 ? y1 : mix(y0, y1, clamp01((x - x0) / (x1 - x0)));
  }
  return table;
}

const sampleTable = (table, value) => {
  const x = clamp01(value) * 255;
  const i = Math.floor(x);
  const f = x - i;
  return table[i] + (table[Math.min(255, i + 1)] - table[i]) * f;
};

/** True when the clip has any colour work the LUT has to bake. */
export function hasGrade(clip) {
  return Boolean(clip.grade || clip.curves || clip.wheels || clip.hsl);
}

/** True when the clip needs the WebGL look pass at all. */
export function hasLook(clip) {
  return hasGrade(clip) || Boolean(clip.effects?.length);
}

/** Stable key for the LUT cache. */
export function gradeKey(clip) {
  return JSON.stringify({
    grade: clip.grade ?? null,
    curves: clip.curves ?? null,
    wheels: clip.wheels ?? null,
    hsl: clip.hsl ?? null,
  });
}

/** Implicit effects created by grade fields, so blur and clarity stay in grade. */
export function gradeEffects(grade) {
  const list = [];
  if (!grade) return list;
  if (grade.clarity) list.push({ type: 'clarity', amount: grade.clarity, radius: 14 });
  if (grade.blur) list.push({ type: 'blur', radius: grade.blur });
  return list;
}

/* -------------------------------------------------------------------------- */
/* LUT                                                                        */
/* -------------------------------------------------------------------------- */

const lutCache = new Map();
const LUT_CACHE_MAX = 6;

/**
 * Build (or reuse) the LUT for a clip. The output is RGBA bytes laid out as
 * x = red, y = blue * size + green, which is the packing the shader expects.
 */
export function lookLut(clip) {
  const key = gradeKey(clip);
  const cached = lutCache.get(key);
  if (cached) return cached;
  const data = buildLut(clip);
  lutCache.set(key, data);
  if (lutCache.size > LUT_CACHE_MAX) lutCache.delete(lutCache.keys().next().value);
  return data;
}

export function buildLut(clip, size = LUT_SIZE) {
  const grade = clip.grade ?? {};
  const curves = clip.curves ?? null;
  const wheels = clip.wheels ?? null;
  const hsl = clip.hsl ?? null;

  const data = new Uint8Array(size * size * size * 4);
  const curve = {
    master: curves?.master ? curveTable(curves.master) : null,
    r: curves?.r ? curveTable(curves.r) : null,
    g: curves?.g ? curveTable(curves.g) : null,
    b: curves?.b ? curveTable(curves.b) : null,
  };

  const wheelList = wheels
    ? ['shadows', 'midtones', 'highlights']
      .map((band) => [band, wheels[band]])
      .filter(([, wheel]) => wheel && (wheel.x || wheel.y || wheel.l))
      .map(([band, wheel]) => {
        const amount = Math.min(1, Math.hypot(wheel.x ?? 0, wheel.y ?? 0));
        const angle = Math.atan2(wheel.y ?? 0, wheel.x ?? 0);
        const hue = ((angle / (Math.PI * 2)) % 1 + 1) % 1;
        const tint = hslToRgb(hue, 0.65, 0.5);
        return { band, amount, tint, lum: wheel.l ?? 0 };
      })
    : [];

  const bands = hsl
    ? HSL_BANDS.filter((band) => hsl[band]).map((band) => ({
      center: HSL_CENTERS[band],
      h: hsl[band].h ?? 0,
      s: hsl[band].s ?? 0,
      l: hsl[band].l ?? 0,
    }))
    : [];

  const contrast = 1 + (grade.contrast ?? 0);
  const exposure = 2 ** (grade.exposure ?? 0);
  const brightness = 1 + (grade.brightness ?? 0);
  const saturation = Math.max(0, 1 + (grade.saturation ?? 0));
  const vibrance = grade.vibrance ?? 0;
  const temperature = grade.temperature ?? 0;
  const tint = grade.tint ?? 0;
  const hueDeg = grade.hue ?? 0;
  const fade = clamp01(grade.fade ?? 0);
  const shadows = grade.shadows ?? 0;
  const highlights = grade.highlights ?? 0;
  const whites = grade.whites ?? 0;
  const blacks = grade.blacks ?? 0;

  const hueCos = Math.cos((hueDeg * Math.PI) / 180);
  const hueSin = Math.sin((hueDeg * Math.PI) / 180);
  const hueMatrix = [
    0.213 + hueCos * 0.787 - hueSin * 0.213,
    0.715 - hueCos * 0.715 - hueSin * 0.715,
    0.072 - hueCos * 0.072 + hueSin * 0.928,
    0.213 - hueCos * 0.213 + hueSin * 0.143,
    0.715 + hueCos * 0.285 + hueSin * 0.14,
    0.072 - hueCos * 0.072 - hueSin * 0.283,
    0.213 - hueCos * 0.213 - hueSin * 0.787,
    0.715 - hueCos * 0.715 + hueSin * 0.715,
    0.072 + hueCos * 0.928 + hueSin * 0.072,
  ];

  let index = 0;
  for (let bi = 0; bi < size; bi += 1) {
    for (let gi = 0; gi < size; gi += 1) {
      for (let ri = 0; ri < size; ri += 1) {
        let r = ri / (size - 1);
        let g = gi / (size - 1);
        let b = bi / (size - 1);

        r *= exposure;
        g *= exposure;
        b *= exposure;

        // White balance: warmth pushes red up and blue down, tint green/magenta.
        r *= 1 + temperature * 0.22;
        b *= 1 - temperature * 0.22;
        g *= 1 + tint * 0.14;
        r *= 1 + tint * 0.04;
        b *= 1 - tint * 0.04;

        r *= brightness;
        g *= brightness;
        b *= brightness;

        r = (r - 0.5) * contrast + 0.5;
        g = (g - 0.5) * contrast + 0.5;
        b = (b - 0.5) * contrast + 0.5;

        const y = luma(clamp01(r), clamp01(g), clamp01(b));
        const shadowW = 1 - smoothstep(0, 0.55, y);
        const highlightW = smoothstep(0.45, 1, y);
        const blackW = 1 - smoothstep(0, 0.22, y);
        const whiteW = smoothstep(0.78, 1, y);
        r += shadows * 0.22 * shadowW + highlights * 0.22 * highlightW + blacks * 0.12 * blackW + whites * 0.12 * whiteW;
        g += shadows * 0.22 * shadowW + highlights * 0.22 * highlightW + blacks * 0.12 * blackW + whites * 0.12 * whiteW;
        b += shadows * 0.22 * shadowW + highlights * 0.22 * highlightW + blacks * 0.12 * blackW + whites * 0.12 * whiteW;

        if (hueDeg) {
          const rr = r;
          const gg = g;
          const bb = b;
          r = rr * hueMatrix[0] + gg * hueMatrix[1] + bb * hueMatrix[2];
          g = rr * hueMatrix[3] + gg * hueMatrix[4] + bb * hueMatrix[5];
          b = rr * hueMatrix[6] + gg * hueMatrix[7] + bb * hueMatrix[8];
        }

        // Saturation and vibrance (vibrance protects saturated colours).
        let y2 = luma(clamp01(r), clamp01(g), clamp01(b));
        if (saturation !== 1) {
          r = y2 + (r - y2) * saturation;
          g = y2 + (g - y2) * saturation;
          b = y2 + (b - y2) * saturation;
        }
        if (vibrance) {
          const [hh, ss, ll] = rgbToHsl(clamp01(r), clamp01(g), clamp01(b));
          const [vr, vg, vb] = hslToRgb(hh, clamp01(ss * (1 + vibrance * (1 - ss))), ll);
          r = mix(r, vr, Math.min(1, Math.abs(vibrance)));
          g = mix(g, vg, Math.min(1, Math.abs(vibrance)));
          b = mix(b, vb, Math.min(1, Math.abs(vibrance)));
        }

        if (curve.r) r = sampleTable(curve.r, r);
        if (curve.g) g = sampleTable(curve.g, g);
        if (curve.b) b = sampleTable(curve.b, b);
        if (curve.master) {
          r = sampleTable(curve.master, r);
          g = sampleTable(curve.master, g);
          b = sampleTable(curve.master, b);
        }

        if (wheelList.length) {
          const y3 = luma(clamp01(r), clamp01(g), clamp01(b));
          const wShadow = 1 - smoothstep(0, 0.5, y3);
          const wHighlight = smoothstep(0.5, 1, y3);
          const wMid = Math.max(0, 1 - wShadow - wHighlight);
          for (const wheel of wheelList) {
            const weight = wheel.band === 'shadows' ? wShadow : wheel.band === 'highlights' ? wHighlight : wMid;
            if (weight <= 0.001) continue;
            const k = weight * wheel.amount * 0.22;
            r += (wheel.tint[0] - 0.5) * k + wheel.lum * weight * 0.3;
            g += (wheel.tint[1] - 0.5) * k + wheel.lum * weight * 0.3;
            b += (wheel.tint[2] - 0.5) * k + wheel.lum * weight * 0.3;
          }
        }

        if (bands.length) {
          r = clamp01(r);
          g = clamp01(g);
          b = clamp01(b);
          let [hh, ss, ll] = rgbToHsl(r, g, b);
          let hueShift = 0;
          let satScale = 1;
          let lightAdd = 0;
          let weightSum = 0;
          const hueDegrees = hh * 360;
          for (const band of bands) {
            let distance = Math.abs(hueDegrees - band.center);
            distance = Math.min(distance, 360 - distance);
            const weight = 1 - Math.min(1, distance / 75);
            if (weight <= 0) continue;
            weightSum += weight;
            hueShift += band.h * weight;
            satScale += band.s * weight;
            lightAdd += band.l * weight;
          }
          if (weightSum > 0) {
            hueShift /= weightSum;
            satScale /= weightSum;
            lightAdd /= weightSum;
            [r, g, b] = hslToRgb(
              ((hh + hueShift / 360) % 1 + 1) % 1,
              clamp01(ss * satScale),
              clamp01(ll + lightAdd * 0.25),
            );
          }
        }

        if (fade) {
          const lift = 0.045;
          r = mix(clamp01(r), lift + clamp01(r) * (1 - lift * 2), fade);
          g = mix(clamp01(g), lift + clamp01(g) * (1 - lift * 2), fade);
          b = mix(clamp01(b), lift + clamp01(b) * (1 - lift * 2), fade);
          r = mix(r, r * 0.82 + 0.09, fade * 0.5);
          g = mix(g, g * 0.82 + 0.09, fade * 0.5);
          b = mix(b, b * 0.82 + 0.11, fade * 0.5);
        }

        data[index] = Math.round(clamp01(r) * 255);
        data[index + 1] = Math.round(clamp01(g) * 255);
        data[index + 2] = Math.round(clamp01(b) * 255);
        data[index + 3] = 255;
        index += 4;
      }
    }
  }
  return data;
}

/** CSS filter fallback for browsers without WebGL. */
export function gradeFilter(grade) {
  if (!grade) return 'none';
  const parts = [];
  const brightness = (1 + (grade.brightness ?? 0)) * 2 ** (grade.exposure ?? 0);
  if (brightness !== 1) parts.push(`brightness(${brightness.toFixed(3)})`);
  if (grade.contrast) parts.push(`contrast(${(1 + grade.contrast).toFixed(3)})`);
  if (grade.saturation) parts.push(`saturate(${Math.max(0, 1 + grade.saturation).toFixed(3)})`);
  if (grade.vibrance) parts.push(`saturate(${(1 + grade.vibrance * 0.4).toFixed(3)})`);
  if (grade.hue) parts.push(`hue-rotate(${grade.hue.toFixed(1)}deg)`);
  if (grade.blur) parts.push(`blur(${grade.blur.toFixed(2)}px)`);
  return parts.length ? parts.join(' ') : 'none';
}

/** Reset the cache — used by tests after mutating a shared fixture. */
export function clearLutCache() {
  lutCache.clear();
}

export { EFFECT_BY_ID };
