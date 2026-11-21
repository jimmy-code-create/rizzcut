/**
 * Per-clip looks: colour grading, temperature, vignette, film grain, chroma key
 * and shape masks.
 *
 * Everything here works on a canvas that is already at canvas resolution and is
 * owned by the renderer, so a look never allocates per frame. The pixel pass in
 * applyChromaKey runs at half resolution: a full 1080p pass costs roughly 40 ms
 * per frame in JavaScript, which is too slow to play back, while half resolution
 * costs about a tenth of that and looks identical after scaling.
 */

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

export function hexToRgb(hex) {
  const value = String(hex ?? '#000000').replace('#', '');
  return [
    parseInt(value.slice(0, 2), 16) || 0,
    parseInt(value.slice(2, 4), 16) || 0,
    parseInt(value.slice(4, 6), 16) || 0,
  ];
}

/** CSS filter string for a grade object. Returns 'none' when nothing is set. */
export function gradeFilter(grade) {
  if (!grade) return 'none';
  const parts = [];
  if (grade.brightness) parts.push(`brightness(${(1 + grade.brightness).toFixed(3)})`);
  if (grade.contrast) parts.push(`contrast(${(1 + grade.contrast).toFixed(3)})`);
  if (grade.saturation) parts.push(`saturate(${(1 + grade.saturation).toFixed(3)})`);
  if (grade.hue) parts.push(`hue-rotate(${grade.hue.toFixed(1)}deg)`);
  if (grade.blur) parts.push(`blur(${grade.blur.toFixed(2)}px)`);
  return parts.length ? parts.join(' ') : 'none';
}

/* -------------------------------------------------------------------------- */
/* grain                                                                      */
/* -------------------------------------------------------------------------- */

let noise = null;

/** A deterministic 160 px grain tile, built once. Same pixels on every frame. */
function noiseTile() {
  if (noise) return noise;
  const size = 160;
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const ctx = tile.getContext('2d');
  const image = ctx.createImageData(size, size);
  let seed = 0x9e3779b9;
  for (let i = 0; i < image.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const value = (seed >>> 24) & 0xff;
    image.data[i] = value;
    image.data[i + 1] = value;
    image.data[i + 2] = value;
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  noise = tile;
  return tile;
}

/* -------------------------------------------------------------------------- */
/* grade overlays                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Temperature, vignette and grain are drawn over the graded image rather than
 * expressed as CSS filters, because Canvas has no temperature or vignette
 * primitive. Each one is inert when its value is 0.
 */
export function paintGradeOverlays(ctx, grade, width, height) {
  if (!grade) return;

  if (grade.temperature) {
    const warm = grade.temperature > 0;
    const alpha = Math.abs(grade.temperature) * 0.28;
    ctx.save();
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = alpha;
    ctx.fillStyle = warm ? '#ff9a3c' : '#3ca8ff';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  if (grade.vignette) {
    const radius = Math.hypot(width, height) * 0.62;
    const gradient = ctx.createRadialGradient(width / 2, height / 2, radius * 0.34, width / 2, height / 2, radius);
    gradient.addColorStop(0, 'rgba(0,0,0,0)');
    gradient.addColorStop(1, `rgba(0,0,0,${clamp(grade.vignette, 0, 1).toFixed(3)})`);
    ctx.save();
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  if (grade.grain) {
    ctx.save();
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = clamp(grade.grain, 0, 1) * 0.5;
    const pattern = ctx.createPattern(noiseTile(), 'repeat');
    if (pattern) {
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
  }
}

/* -------------------------------------------------------------------------- */
/* chroma key                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Remove `key.color` from `source`, writing the result back into `source`.
 * `scratch` is a reusable half-resolution canvas.
 *
 * tolerance: how close a pixel must be to the key colour to vanish (0..1).
 * softness:  width of the soft edge beyond the tolerance.
 * spill:     pull the key hue out of the surviving edge pixels.
 */
export function applyChromaKey(source, scratch, key, width, height) {
  const scale = 0.5;
  const w = Math.max(2, Math.round(width * scale));
  const h = Math.max(2, Math.round(height * scale));
  if (scratch.width !== w || scratch.height !== h) {
    scratch.width = w;
    scratch.height = h;
  }
  const sctx = scratch.getContext('2d', { willReadFrequently: true });
  sctx.setTransform(1, 0, 0, 1, 0, 0);
  sctx.globalAlpha = 1;
  sctx.globalCompositeOperation = 'source-over';
  sctx.clearRect(0, 0, w, h);
  sctx.drawImage(source, 0, 0, w, h);

  let image;
  try {
    image = sctx.getImageData(0, 0, w, h);
  } catch {
    return; // tainted canvas (a cross-origin source): leave the frame alone
  }
  const data = image.data;
  const [kr, kg, kb] = hexToRgb(key.color);
  const inner = clamp(key.tolerance ?? 0.3, 0, 1) * 300;
  const outer = inner + Math.max(1, clamp(key.softness ?? 0.16, 0, 1) * 260);
  const spill = clamp(key.spill ?? 0.4, 0, 1);
  // De-spill the channel the key colour leans on hardest.
  const dominant = kg >= kr && kg >= kb ? 1 : kr >= kb ? 0 : 2;

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const dr = data[i] - kr;
    const dg = data[i + 1] - kg;
    const db = data[i + 2] - kb;
    const distance = Math.sqrt(dr * dr + dg * dg + db * db);

    if (distance <= inner) {
      data[i + 3] = 0;
      continue;
    }
    if (distance < outer) {
      const edge = (distance - inner) / (outer - inner);
      data[i + 3] = Math.round(data[i + 3] * edge);
    }
    if (spill > 0) {
      const a = data[i];
      const b = data[i + 3];
      const other = dominant === 1
        ? (data[i] + data[i + 2]) / 2
        : dominant === 0
          ? (data[i + 1] + data[i + 2]) / 2
          : (data[i] + data[i + 1]) / 2;
      data[i + dominant] = Math.round(data[i + dominant] * (1 - spill) + other * spill);
      data[i] = a;
      data[i + 3] = b;
    }
  }

  sctx.putImageData(image, 0, 0);
  const tctx = source.getContext('2d');
  tctx.save();
  tctx.setTransform(1, 0, 0, 1, 0, 0);
  tctx.globalAlpha = 1;
  tctx.globalCompositeOperation = 'source-over';
  tctx.clearRect(0, 0, width, height);
  tctx.imageSmoothingEnabled = true;
  tctx.drawImage(scratch, 0, 0, width, height);
  tctx.restore();
}

/* -------------------------------------------------------------------------- */
/* masks                                                                      */
/* -------------------------------------------------------------------------- */

function shapePath(ctx, mask, width, height) {
  const shape = mask.shape ?? 'rect';
  const w = (mask.w ?? 0.5) * width;
  const h = (mask.h ?? 0.5) * height;

  if (shape === 'polygon' && Array.isArray(mask.points) && mask.points.length >= 3) {
    ctx.beginPath();
    mask.points.forEach(([px, py], index) => {
      const x = px * width;
      const y = py * height;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    return;
  }

  ctx.beginPath();
  if (shape === 'ellipse') {
    ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
  } else if (shape === 'triangle') {
    ctx.moveTo(0, -h / 2);
    ctx.lineTo(w / 2, h / 2);
    ctx.lineTo(-w / 2, h / 2);
    ctx.closePath();
  } else {
    ctx.rect(-w / 2, -h / 2, w, h);
  }
}

/**
 * Keep only the masked part of `target` (or everything but it, when inverted).
 * Feather is a blur of the mask edge, in a fraction of the short canvas side.
 */
export function paintMask(target, mask, width, height) {
  const ctx = target.getContext('2d');
  const feather = clamp(mask.feather ?? 0, 0, 0.5) * Math.min(width, height) * 0.5;
  const cx = (mask.x ?? 0.25) * width + ((mask.w ?? 0.5) * width) / 2;
  const cy = (mask.y ?? 0.25) * height + ((mask.h ?? 0.5) * height) / 2;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = mask.invert ? 'destination-in' : 'destination-in';

  if (mask.invert) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'destination-out';
  }

  if (mask.shape !== 'polygon') {
    ctx.translate(cx, cy);
    ctx.rotate(((mask.rotate ?? 0) * Math.PI) / 180);
  }
  if (feather > 0.2 && typeof ctx.filter === 'string') ctx.filter = `blur(${feather.toFixed(2)}px)`;
  ctx.fillStyle = '#ffffff';
  shapePath(ctx, mask, width, height);
  ctx.fill();
  ctx.restore();
}
