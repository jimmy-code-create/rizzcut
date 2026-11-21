/**
 * The eight transition presets. Each one composites two already-rendered layers:
 * `from` (the outgoing clip, or an empty layer when the transition plays against
 * the background) and `to` (the incoming clip). Progress p runs 0 to 1 across the
 * clip's transitionIn window.
 */

const DIRECTIONS = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
};

function easeInOut(p) {
  return p < 0.5 ? 4 * p * p * p : 1 - ((-2 * p + 2) ** 3) / 2;
}

function easeOut(p) {
  return 1 - (1 - p) ** 3;
}

/** Canvas filter support is tested once: a browser without it still gets the motion. */
function setBlur(ctx, pixels) {
  if (!pixels) return;
  if (typeof ctx.filter === 'string') ctx.filter = `blur(${pixels.toFixed(2)}px)`;
}

function clearFilter(ctx) {
  if (typeof ctx.filter === 'string') ctx.filter = 'none';
}

function drawScaled(ctx, layer, width, height, scale) {
  const w = width * scale;
  const h = height * scale;
  ctx.drawImage(layer, (width - w) / 2, (height - h) / 2, w, h);
}

function fade(ctx, spec, p, from, to, hasFrom, width, height) {
  const e = easeInOut(p);
  if (hasFrom) ctx.drawImage(from, 0, 0, width, height);
  ctx.globalAlpha = e;
  ctx.drawImage(to, 0, 0, width, height);
  ctx.globalAlpha = 1;
}

function whip(ctx, spec, p, from, to, hasFrom, width, height) {
  const params = spec.params ?? {};
  const direction = DIRECTIONS[params.direction] ?? DIRECTIONS.left;
  const blur = (params.blur ?? 12) * Math.sin(Math.PI * p);
  const e = easeInOut(p);
  const distance = direction.x !== 0 ? width : height;

  ctx.save();
  setBlur(ctx, blur);
  ctx.globalAlpha = hasFrom ? 1 : 0;
  ctx.translate(direction.x * e * distance, direction.y * e * distance);
  if (hasFrom) ctx.drawImage(from, 0, 0, width, height);
  ctx.restore();

  ctx.save();
  setBlur(ctx, blur);
  ctx.translate(-direction.x * (1 - e) * distance, -direction.y * (1 - e) * distance);
  ctx.drawImage(to, 0, 0, width, height);
  ctx.restore();

  clearFilter(ctx);
  ctx.globalAlpha = 1;
}

function zoom(ctx, spec, p, from, to, hasFrom, width, height) {
  const params = spec.params ?? {};
  const e = easeOut(p);

  if (hasFrom) {
    ctx.save();
    ctx.globalAlpha = 1 - e * 0.85;
    drawScaled(ctx, from, width, height, 1 + 0.15 * e);
    ctx.restore();
  }

  const startScale = params.from ?? 1.6;
  const scale = startScale + (1 - startScale) * e;

  ctx.save();
  ctx.globalAlpha = e;
  setBlur(ctx, (params.blur ?? 6) * (1 - e));
  drawScaled(ctx, to, width, height, scale > 0.001 ? scale : 0.001);
  ctx.restore();

  clearFilter(ctx);
  ctx.globalAlpha = 1;
}

function maskPath(ctx, shape, e, width, height, direction, bars) {
  const origin = {
    left: { x: 0, y: height / 2 },
    right: { x: width, y: height / 2 },
    up: { x: width / 2, y: 0 },
    down: { x: width / 2, y: height },
  }[direction] ?? { x: 0, y: height / 2 };

  if (shape === 'bars') {
    const count = Math.max(2, Math.round(bars));
    const lag = 0.12;
    if (direction === 'left' || direction === 'right') {
      const barWidth = width / count;
      for (let i = 0; i < count; i += 1) {
        const order = direction === 'right' ? count - 1 - i : i;
        const barP = Math.min(1, Math.max(0, e * (1 + lag * count) - order * lag));
        const x = direction === 'right' ? width - (i + 1) * barWidth : i * barWidth;
        ctx.rect(x, 0, barWidth * barP, height);
      }
      return;
    }
    const barHeight = height / count;
    for (let i = 0; i < count; i += 1) {
      const order = direction === 'down' ? count - 1 - i : i;
      const barP = Math.min(1, Math.max(0, e * (1 + lag * count) - order * lag));
      const y = direction === 'down' ? height - (i + 1) * barHeight : i * barHeight;
      ctx.rect(0, y, width, barHeight * barP);
    }
    return;
  }

  const radius = e * Math.hypot(width, height) * 1.05;
  if (shape === 'diamond') {
    ctx.moveTo(origin.x, origin.y - radius);
    ctx.lineTo(origin.x + radius * (width / height), origin.y);
    ctx.lineTo(origin.x, origin.y + radius);
    ctx.lineTo(origin.x - radius * (width / height), origin.y);
    ctx.closePath();
    return;
  }
  ctx.arc(origin.x, origin.y, Math.max(0.01, radius), 0, Math.PI * 2);
}

function shapeWipe(ctx, spec, p, from, to, hasFrom, width, height) {
  const params = spec.params ?? {};
  const e = easeInOut(p);
  if (hasFrom) ctx.drawImage(from, 0, 0, width, height);

  ctx.save();
  ctx.beginPath();
  maskPath(ctx, params.shape ?? 'circle', e, width, height, params.direction ?? 'left', params.bars ?? 6);
  ctx.clip();
  ctx.drawImage(to, 0, 0, width, height);
  ctx.restore();
}

/** A hard-edged directional push: the outgoing frame is shoved out by the new one. */
function push(ctx, spec, p, from, to, hasFrom, width, height) {
  const params = spec.params ?? {};
  const direction = DIRECTIONS[params.direction] ?? DIRECTIONS.left;
  const e = easeInOut(p);
  const x = direction.x * width;
  const y = direction.y * height;

  if (hasFrom) {
    ctx.save();
    ctx.translate(x * e, y * e);
    ctx.drawImage(from, 0, 0, width, height);
    ctx.restore();
  }
  ctx.save();
  ctx.translate(-x * (1 - e), -y * (1 - e));
  ctx.drawImage(to, 0, 0, width, height);
  ctx.restore();
}

/** Deterministic 0..1 noise for slice jitter. */
function noise(seed) {
  let n = seed | 0;
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
  n = Math.imul(n ^ (n >>> 12), 0x297a2d39);
  n ^= n >>> 15;
  return (n >>> 0) / 4294967296;
}

/** Horizontal slices of the incoming frame arrive at different times, with RGB fringes. */
function glitchSlice(ctx, spec, p, from, to, hasFrom, width, height) {
  const params = spec.params ?? {};
  const intensity = params.intensity ?? 0.6;
  const count = Math.max(3, Math.round(params.slices ?? 12));
  const e = easeInOut(p);
  const band = height / count;

  if (hasFrom) ctx.drawImage(from, 0, 0, width, height);

  for (let i = 0; i < count; i += 1) {
    const appear = Math.min(1, Math.max(0, (e - (i / count) * 0.42) / 0.58));
    const jitter = (noise(i * 37 + Math.floor(p * 10)) - 0.5) * intensity * width * 0.09 * (1 - e);
    const y = i * band;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y, width, band + 0.5);
    ctx.clip();
    ctx.globalAlpha = appear;
    ctx.drawImage(to, jitter, 0, width, height);
    ctx.restore();

    if (appear > 0.05 && intensity > 0.01) {
      const fringe = Math.max(1, width * 0.006 * intensity * (1 - e));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.beginPath();
      ctx.rect(0, y, width, band + 0.5);
      ctx.clip();
      ctx.globalAlpha = appear * 0.12 * intensity;
      ctx.fillStyle = '#FF3B30';
      ctx.fillRect(jitter - fringe, y, width, band);
      ctx.fillStyle = '#22D3EE';
      ctx.fillRect(jitter + fringe, y, width, band);
      ctx.restore();
    }
  }
}

/** A centred iris opens over the outgoing frame. */
function iris(ctx, spec, p, from, to, hasFrom, width, height) {
  const params = spec.params ?? {};
  const e = easeInOut(p);
  if (hasFrom) ctx.drawImage(from, 0, 0, width, height);

  ctx.save();
  ctx.beginPath();
  if (params.shape === 'rect') {
    const halfW = (width / 2) * e;
    const halfH = (height / 2) * e;
    ctx.rect(width / 2 - halfW, height / 2 - halfH, halfW * 2, halfH * 2);
  } else {
    ctx.arc(width / 2, height / 2, Math.max(0.01, e * Math.hypot(width, height) * 0.55), 0, Math.PI * 2);
  }
  ctx.clip();
  ctx.drawImage(to, 0, 0, width, height);
  ctx.restore();
}

/** Cross-dissolve with a warm light band sweeping across the frame. */
function lightSweep(ctx, spec, p, from, to, hasFrom, width, height) {
  const params = spec.params ?? {};
  const angle = ((params.angle ?? 24) * Math.PI) / 180;
  const band = params.width ?? 0.34;
  const intensity = params.intensity ?? 0.85;
  const e = easeInOut(p);

  if (hasFrom) ctx.drawImage(from, 0, 0, width, height);
  ctx.save();
  ctx.globalAlpha = e;
  ctx.drawImage(to, 0, 0, width, height);
  ctx.restore();

  const travel = (e * 1.5 - 0.25) * width;
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'screen';
  const gradient = ctx.createLinearGradient(travel - width * band, 0, travel + width * band, 0);
  const peak = intensity * Math.sin(Math.PI * Math.min(1, Math.max(0, e))) * 0.75;
  gradient.addColorStop(0, 'rgba(255, 242, 214, 0)');
  gradient.addColorStop(0.5, `rgba(255, 242, 214, ${peak.toFixed(3)})`);
  gradient.addColorStop(1, 'rgba(255, 242, 214, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(-width, -height, width * 2, height * 2);
  ctx.restore();
}

const PRESETS = {
  fade,
  whip,
  zoom,
  'shape-wipe': shapeWipe,
  push,
  'glitch-slice': glitchSlice,
  iris,
  'light-sweep': lightSweep,
};

/**
 * @param {CanvasRenderingContext2D} ctx destination (the track layer)
 * @param {{preset: string, params: object}} spec resolved transition asset
 * @param {number} p progress 0..1
 * @param {HTMLCanvasElement} from outgoing layer
 * @param {HTMLCanvasElement} to incoming layer
 * @param {boolean} hasFrom false when there is no previous clip to blend with
 */
export function paintTransition(ctx, spec, p, from, to, hasFrom, width, height) {
  const preset = PRESETS[spec.preset] ?? fade;
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  preset(ctx, spec, p, from, to, hasFrom, width, height);
  ctx.restore();
  ctx.globalAlpha = 1;
  clearFilter(ctx);
}
