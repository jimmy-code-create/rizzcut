/**
 * Text layout and the eight text animation presets.
 *
 * Layout is measured on the full string before any animation runs, so a
 * typewriter never reflows mid-sentence. Every jitter value is a hash of the
 * local time, so the same `t` always draws the same pixels.
 */

import { clamp, sampleClipProps } from '../timeline/model.js';

export const FONT_STACKS = {
  sans: '"Helvetica Neue", Helvetica, Arial, system-ui, sans-serif',
  serif: 'Georgia, "Times New Roman", Times, serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
  condensed: '"Arial Narrow", "Helvetica Neue", Impact, "Liberation Sans Narrow", sans-serif',
};

const DEFAULT_LINE_HEIGHT = 1.15;

function fontString(style, sizePx) {
  return `${style.weight} ${sizePx}px ${FONT_STACKS[style.font] ?? FONT_STACKS.sans}`;
}

function easeOutCubic(p) {
  return 1 - (1 - p) ** 3;
}

function easeInCubic(p) {
  return p * p * p;
}

/** Deterministic 0..1 noise: the same seed always gives the same value. */
export function hash(seed) {
  let n = seed | 0;
  n = (n ^ 61) ^ (n >>> 16);
  n += n << 3;
  n = n ^ (n >>> 4);
  n = Math.imul(n, 0x27d4eb2d);
  n = n ^ (n >>> 15);
  return (n >>> 0) / 4294967296;
}

/* -------------------------------------------------------------------------- */
/* layout                                                                     */
/* -------------------------------------------------------------------------- */

function wrapLine(ctx, text, maxWidth) {
  if (!text) return [''];
  if (ctx.measureText(text).width <= maxWidth) return [text];

  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';

  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = '';

    if (ctx.measureText(word).width <= maxWidth) {
      line = word;
      continue;
    }
    // A single word longer than the column: break it by character.
    let chunk = '';
    for (const char of word) {
      if (ctx.measureText(chunk + char).width > maxWidth && chunk) {
        lines.push(chunk);
        chunk = '';
      }
      chunk += char;
    }
    line = chunk;
  }

  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

/** Lines, line height and block height in pixels for one text clip. */
export function layoutText(ctx, clip, model) {
  const sizePx = clip.style.size * model.height;
  const maxWidth = clip.box.width * model.width;

  ctx.save();
  ctx.font = fontString(clip.style, sizePx);
  const lines = [];
  for (const raw of String(clip.text).split('\n')) lines.push(...wrapLine(ctx, raw, maxWidth));
  ctx.restore();

  const lineHeight = sizePx * (clip.style.lineHeight ?? DEFAULT_LINE_HEIGHT);
  return { lines, sizePx, lineHeight, blockHeight: lines.length * lineHeight, maxWidth };
}

/* -------------------------------------------------------------------------- */
/* presets                                                                    */
/* -------------------------------------------------------------------------- */

function pop(fx, params, p, direction) {
  const overshoot = params.overshoot ?? 1.16;
  if (direction === 'in') {
    const bump = Math.sin(Math.PI * Math.min(1, p)) * (1 - p);
    fx.scale *= (0.72 + 0.28 * easeOutCubic(p)) * (1 + (overshoot - 1) * bump * 1.6);
    fx.alpha *= Math.min(1, p * 2.6);
  } else {
    fx.scale *= 1 - 0.16 * easeInCubic(p);
    fx.alpha *= 1 - p;
  }
}

function typewriter(fx, params, p, direction, spec) {
  const cps = params.charsPerSecond ?? 24;
  const chars = Math.floor((cps * p * spec.duration) / 1000);
  if (direction === 'in') {
    fx.reveal = Math.min(fx.reveal, chars);
    if (params.cursor ?? true) fx.cursor = true;
    if (p >= 1) fx.reveal = Infinity;
  } else {
    fx.hide = Math.max(fx.hide, chars);
    fx.cursor = false;
  }
}

function slideUp(fx, params, p, direction, model, spec) {
  const distance = (params.distance ?? 0.1) * model.height;
  const stagger = params.stagger ?? 60;
  const elapsed = p * spec.duration;
  const lineDuration = Math.max(1, spec.duration * 0.65);

  fx.lineFn = (index) => {
    if (direction === 'in') {
      const lineP = clamp((elapsed - index * stagger) / lineDuration, 0, 1);
      return { alpha: Math.min(1, lineP * 2.2), dy: (1 - easeOutCubic(lineP)) * distance };
    }
    const lineP = clamp((elapsed - index * stagger) / lineDuration, 0, 1);
    return { alpha: 1 - lineP, dy: -easeInCubic(lineP) * distance * 0.6 };
  };
}

function glitch(fx, params, p, direction) {
  const intensity = params.intensity ?? 0.55;
  const split = params.rgbSplit ?? 4;
  const amount = direction === 'in' ? (1 - p) ** 0.8 : p ** 0.7;

  fx.alpha *= direction === 'in' ? Math.min(1, p * 4) : 1 - p * 0.85;
  if (amount <= 0.004 || intensity <= 0) return;
  fx.glitch = { amount, intensity, split: split * amount };
}

function wordCascade(fx, params, p, direction, spec, model) {
  fx.words = {
    stagger: params.stagger ?? 90,
    distance: params.distance ?? 0.08,
    direction,
    elapsed: p * spec.duration,
    duration: spec.duration,
    height: model.height,
  };
}

function trackingIn(fx, params, p, direction, spec) {
  fx.tracking = {
    spread: params.spread ?? 0.2,
    stagger: params.stagger ?? 18,
    progress: direction === 'in' ? 1 - easeOutCubic(p) : easeInCubic(p),
    elapsed: p * spec.duration,
    duration: spec.duration,
    direction,
  };
  fx.alpha *= direction === 'in' ? Math.min(1, p * 2.6) : 1 - p;
}

function focusPull(fx, params, p, direction) {
  const blur = params.blur ?? 16;
  fx.blur = direction === 'in' ? blur * (1 - easeOutCubic(p)) : blur * easeInCubic(p);
  fx.alpha *= direction === 'in' ? Math.min(1, p * 2.2) : 1 - p;
}

function centerWipe(fx, params, p, direction) {
  fx.wipe = {
    axis: params.axis ?? 'horizontal',
    progress: direction === 'in' ? easeOutCubic(p) : 1 - easeInCubic(p),
  };
}

function applyPreset(fx, spec, p, direction, model) {
  switch (spec.preset) {
    case 'pop-in':
      return pop(fx, spec.params, p, direction);
    case 'typewriter':
      return typewriter(fx, spec.params, p, direction, spec);
    case 'slide-up':
      return slideUp(fx, spec.params, p, direction, model, spec);
    case 'glitch':
      return glitch(fx, spec.params, p, direction);
    case 'word-cascade':
      return wordCascade(fx, spec.params, p, direction, spec, model);
    case 'tracking-in':
      return trackingIn(fx, spec.params, p, direction, spec);
    case 'focus-pull':
      return focusPull(fx, spec.params, p, direction);
    case 'center-wipe':
      return centerWipe(fx, spec.params, p, direction);
    default:
      // Any asset we do not know how to animate still fades, never breaks.
      fx.alpha *= direction === 'in' ? p : 1 - p;
  }
}

/* -------------------------------------------------------------------------- */
/* drawing                                                                    */
/* -------------------------------------------------------------------------- */

export function drawTextClip(target, clip, model, tAbs) {
  const local = clamp(tAbs - clip.start, 0, clip.duration);
  const props = sampleClipProps(clip, local);
  if (props.opacity <= 0.002) return;

  const layout = layoutText(target, clip, model);
  const fx = {
    alpha: props.opacity,
    scale: props.scale,
    dx: 0,
    dy: 0,
    reveal: Infinity,
    hide: 0,
    cursor: false,
    lineFn: null,
    glitch: null,
    words: null,
    tracking: null,
    blur: 0,
    wipe: null,
  };

  if (clip.textIn) applyPreset(fx, clip.textIn, clamp(local / clip.textIn.duration, 0, 1), 'in', model);
  if (clip.textOut) {
    const start = clip.duration - clip.textOut.duration;
    applyPreset(fx, clip.textOut, clamp((local - start) / clip.textOut.duration, 0, 1), 'out', model);
  }
  if (fx.alpha <= 0.002) return;

  paintBlock(target, clip, model, layout, props, fx, local);
}

function paintBlock(ctx, clip, model, layout, props, fx, local) {
  const style = clip.style;
  const box = clip.box;
  const pivotX = box.x * model.width + props.x * model.width;
  const pivotY = box.y * model.height + props.y * model.height;
  const columnWidth = box.width * model.width;
  const top = box.valign === 'top' ? 0 : box.valign === 'bottom' ? -layout.blockHeight : -layout.blockHeight / 2;

  ctx.save();
  ctx.translate(pivotX + fx.dx, pivotY + fx.dy);
  ctx.rotate((props.rotate * Math.PI) / 180);
  const scale = Math.max(0.001, props.scale * fx.scale);
  ctx.scale(scale, scale);
  ctx.font = fontString(style, layout.sizePx);
  ctx.textAlign = style.align;
  ctx.textBaseline = 'middle';
  ctx.globalAlpha = clamp(fx.alpha, 0, 1);
  if (fx.blur > 0.05 && typeof ctx.filter === 'string') ctx.filter = `blur(${fx.blur.toFixed(2)}px)`;

  const alignX = style.align === 'left' ? -columnWidth / 2 : style.align === 'right' ? columnWidth / 2 : 0;
  const totalChars = layout.lines.reduce((n, line) => n + line.length, 0);
  const reveal = fx.reveal === Infinity ? totalChars : Math.min(totalChars, fx.reveal);
  const budget = Math.max(0, reveal - fx.hide);

  if (style.plate) {
    const pad = (style.plate.padding ?? 0.06) * layout.sizePx + layout.sizePx * 0.12;
    ctx.save();
    ctx.globalAlpha *= style.plate.opacity ?? 0.65;
    ctx.fillStyle = style.plate.color ?? '#000000';
    const width = columnWidth + pad * 2;
    const height = layout.blockHeight + pad * 2;
    const radius = Math.min(style.plate.radius ?? 0, width / 2, height / 2);
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(-width / 2, top - pad, width, height, radius);
    else ctx.rect(-width / 2, top - pad, width, height);
    ctx.fill();
    ctx.restore();
  }

  if (style.shadow) {
    ctx.shadowColor = style.shadow.color ?? 'rgba(0, 0, 0, 0.6)';
    ctx.shadowBlur = style.shadow.blur ?? 0;
    ctx.shadowOffsetX = style.shadow.x ?? 0;
    ctx.shadowOffsetY = style.shadow.y ?? 0;
  }

  if (fx.wipe) clipWipe(ctx, layout, columnWidth, top, fx.wipe);

  if (fx.words) {
    drawWords(ctx, layout, style, alignX, top, fx);
  } else if (fx.tracking) {
    drawTracked(ctx, layout, style, alignX, top, fx);
  } else {
    if (fx.glitch) drawGlitchCopies(ctx, model, layout, style, alignX, top, budget, fx.glitch, local);
    drawLines(ctx, layout, style, alignX, top, budget, fx, local);
  }

  ctx.restore();
}

/** Clip the text to a band that opens from the centre outward. */
function clipWipe(ctx, layout, columnWidth, top, wipe) {
  const e = clamp(wipe.progress, 0, 1);
  const pad = layout.sizePx * 0.5;
  const fullHeight = layout.blockHeight + pad * 2;
  ctx.beginPath();
  if (wipe.axis === 'vertical') {
    const half = (fullHeight / 2) * e;
    const mid = top + layout.blockHeight / 2;
    ctx.rect(-columnWidth, mid - half, columnWidth * 2, half * 2);
  } else {
    const half = (columnWidth / 2) * e;
    ctx.rect(-half, top - pad, half * 2, fullHeight);
  }
  ctx.clip();
}

function fillStyled(ctx, text, x, y, style, color) {
  const stroke = style.stroke;
  if ((stroke?.width ?? 0) > 0) {
    const size = Number.parseFloat(String(ctx.font).match(/([\d.]+)px/)?.[1] ?? 0) || 0;
    // Draw the stroke first at double width: half of it sits outside the glyph
    // and the fill covers the inner half, so a thick border never eats the text.
    ctx.strokeStyle = stroke.color ?? '#000000';
    ctx.lineWidth = Math.max(1, size * stroke.width * 2);
    ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function lineStartX(ctx, style, line, alignX) {
  const width = ctx.measureText(line).width;
  if (style.align === 'left') return alignX;
  if (style.align === 'right') return alignX - width;
  return -width / 2;
}

function wordTokens(line) {
  return line.match(/\s+|\S+/g) ?? [];
}

/** Word-by-word cascade, in reading order or reversed on the way out. */
function drawWords(ctx, layout, style, alignX, top, fx) {
  const cfg = fx.words;
  const all = layout.lines.map(wordTokens);
  const total = all.reduce((n, tokens) => n + tokens.filter((token) => /\S/.test(token)).length, 0);
  if (!total) return;

  const stagger = total > 1 ? Math.min(cfg.stagger, (cfg.duration * 0.55) / (total - 1)) : 0;
  const span = Math.max(70, cfg.duration - stagger * (total - 1));
  const distance = cfg.distance * cfg.height;
  const baseAlpha = ctx.globalAlpha;
  let seen = 0;

  ctx.save();
  ctx.textAlign = 'left';
  for (let li = 0; li < layout.lines.length; li += 1) {
    const y = top + layout.lineHeight * (li + 0.5);
    let x = lineStartX(ctx, style, layout.lines[li], alignX);
    const tokens = all[li];

    for (const token of tokens) {
      const width = ctx.measureText(token).width;
      if (!/\S/.test(token)) {
        x += width;
        continue;
      }

      const order = cfg.direction === 'in' ? seen : total - 1 - seen;
      const local = clamp((cfg.elapsed - order * stagger) / span, 0, 1);
      const eased = cfg.direction === 'in' ? easeOutCubic(local) : easeInCubic(local);
      const alpha = cfg.direction === 'in' ? Math.min(1, eased * 1.4) : 1 - eased;
      const dy = cfg.direction === 'in' ? (1 - eased) * distance : -eased * distance * 0.7;

      ctx.globalAlpha = baseAlpha * alpha;
      fillStyled(ctx, token, x, y + dy, style, style.color);
      x += width;
      seen += 1;
    }
  }
  ctx.restore();
}

/** Letters settle from wide tracking to their final spacing. */
function drawTracked(ctx, layout, style, alignX, top, fx) {
  const cfg = fx.tracking;
  const tracking = cfg.spread * layout.sizePx * cfg.progress;
  const baseAlpha = ctx.globalAlpha;
  let index = 0;

  ctx.save();
  ctx.textAlign = 'left';
  for (let li = 0; li < layout.lines.length; li += 1) {
    const line = layout.lines[li];
    const y = top + layout.lineHeight * (li + 0.5);
    const widths = [...line].map((char) => ctx.measureText(char).width);
    const naturalWidth = widths.reduce((sum, width) => sum + width, 0);
    // Never let expanded tracking push a line out of its own text box.
    const lineTracking = line.length > 1
      ? Math.min(tracking, Math.max(0, (layout.maxWidth - naturalWidth) / (line.length - 1)))
      : 0;
    const totalWidth = naturalWidth + lineTracking * Math.max(0, line.length - 1);
    let x = style.align === 'left' ? alignX : style.align === 'right' ? alignX - totalWidth : -totalWidth / 2;

    for (let ci = 0; ci < line.length; ci += 1) {
      const char = line[ci];
      if (char !== ' ') {
        const local = clamp((cfg.elapsed - index * cfg.stagger) / Math.max(80, cfg.duration * 0.5), 0, 1);
        const alpha = cfg.direction === 'in' ? Math.min(1, local * 1.6) : 1;
        ctx.globalAlpha = baseAlpha * alpha;
        fillStyled(ctx, char, x, y, style, style.color);
      }
      x += widths[ci] + lineTracking;
      index += 1;
    }
  }
  ctx.restore();
}

function drawLines(ctx, layout, style, alignX, top, budget, fx, local) {
  let remaining = budget;
  let lastShown = '';

  for (let i = 0; i < layout.lines.length; i += 1) {
    const line = layout.lines[i];
    if (remaining <= 0) break;
    const shown = remaining >= line.length ? line : line.slice(0, remaining);
    remaining -= line.length;
    if (!shown) continue;
    lastShown = shown;

    const lineFx = fx.lineFn ? fx.lineFn(i, layout.lines.length) : null;
    ctx.save();
    if (lineFx) {
      if (lineFx.alpha !== undefined) ctx.globalAlpha = clamp(fx.alpha * lineFx.alpha, 0, 1);
      if (lineFx.dy) ctx.translate(0, lineFx.dy);
    }
    const y = top + layout.lineHeight * (i + 0.5);
    fillStyled(ctx, shown, alignX, y, style, style.color);

    if (fx.cursor && remaining <= 0) {
      const width = ctx.measureText(shown).width;
      const cursorX = style.align === 'left' ? alignX + width : style.align === 'right' ? alignX - width : width / 2;
      drawCursor(ctx, style, layout.sizePx, cursorX, y, local);
    }
    ctx.restore();
  }

  // Nothing revealed yet but the cursor is on: still show it at the column start.
  if (fx.cursor && budget <= 0 && !lastShown) {
    const y = top + layout.lineHeight * 0.5;
    drawCursor(ctx, style, layout.sizePx, alignX, y, local);
  }
}

function drawCursor(ctx, style, sizePx, x, y, local) {
  const on = Math.floor(local / 480) % 2 === 0;
  if (!on) return;
  const width = Math.max(2, sizePx * 0.09);
  ctx.globalAlpha *= 0.85;
  ctx.fillStyle = style.color;
  ctx.fillRect(x + sizePx * 0.04, y - sizePx * 0.44, width, sizePx * 0.88);
}

function drawAllLines(ctx, layout, style, alignX, top, budget, color) {
  let remaining = budget;
  for (let i = 0; i < layout.lines.length; i += 1) {
    const line = layout.lines[i];
    if (remaining <= 0) break;
    const shown = remaining >= line.length ? line : line.slice(0, remaining);
    remaining -= line.length;
    if (!shown) continue;
    fillStyled(ctx, shown, alignX, top + layout.lineHeight * (i + 0.5), style, color);
  }
}

function drawGlitchCopies(ctx, model, layout, style, alignX, top, budget, glitch, local) {
  if (budget <= 0) return;
  const seed = Math.floor(local / 55);
  const jitter = (hash(seed) - 0.5) * 2 * glitch.intensity * 14 * glitch.amount;
  const split = glitch.split + jitter * 0.4;
  const baseAlpha = ctx.globalAlpha;

  ctx.save();
  ctx.globalAlpha = baseAlpha * 0.5;
  ctx.globalCompositeOperation = 'lighter';
  drawAllLines(ctx, layout, style, alignX + split, top, budget, '#FF2D55');
  drawAllLines(ctx, layout, style, alignX - split, top, budget, '#22D3EE');

  ctx.globalAlpha = baseAlpha;
  const bands = 3;
  const bandHeight = layout.blockHeight / bands;
  for (let b = 0; b < bands; b += 1) {
    const shift = (hash(seed * 31 + b) - 0.5) * 2 * glitch.intensity * 44 * glitch.amount;
    ctx.save();
    ctx.beginPath();
    ctx.rect(-model.width, top + bandHeight * b, model.width * 2, bandHeight);
    ctx.clip();
    drawAllLines(ctx, layout, style, alignX + shift, top, budget, style.color);
    ctx.restore();
  }
  ctx.restore();
}
