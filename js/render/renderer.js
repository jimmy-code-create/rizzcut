/**
 * Frame renderer.
 *
 * One deterministic function: renderAt(t) draws the project at time t. Called
 * twice with the same t it produces the same pixels, which is what makes the
 * scrub bar and the export trustworthy.
 *
 * Each clip is drawn into a content canvas, optionally keyed, graded and
 * masked, then composited onto the canvas with its own opacity and blend mode.
 * Transitions blend two already-composited clips through the transition presets.
 */

import { drawTextClip } from './text.js';
import { paintTransition } from './transitions.js';
import { applyChromaKey, paintGradeOverlays, paintMask } from './effects.js';
import { gradeFilter, hasLook } from './grade.js';
import { createLookPipeline } from './gl-effects.js';
import { clipSpeedAt, clipsAt, sampleClipProps, sourceTimeAt, transitionAt } from '../timeline/model.js';

function fitRect(sourceWidth, sourceHeight, targetWidth, targetHeight, fit = 'cover') {
  if (fit === 'stretch') return { x: 0, y: 0, w: targetWidth, h: targetHeight };
  const scale = fit === 'contain'
    ? Math.min(targetWidth / sourceWidth, targetHeight / sourceHeight)
    : Math.max(targetWidth / sourceWidth, targetHeight / sourceHeight);
  const w = sourceWidth * scale;
  const h = sourceHeight * scale;
  return { x: (targetWidth - w) / 2, y: (targetHeight - h) / 2, w, h };
}

function resetContext(ctx, width, height) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  if (typeof ctx.filter === 'string') ctx.filter = 'none';
  ctx.clearRect(0, 0, width, height);
}

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** A clip whose file is missing still draws something informative. */
function drawOffline(target, clip, item) {
  const label = item?.name ?? clip.media ?? 'Media';
  const gradient = target.createLinearGradient(0, 0, 0, target.canvas.height);
  gradient.addColorStop(0, '#131c2c');
  gradient.addColorStop(1, '#0b1220');
  target.save();
  target.setTransform(1, 0, 0, 1, 0, 0);
  target.fillStyle = gradient;
  target.fillRect(0, 0, target.canvas.width, target.canvas.height);
  target.strokeStyle = 'rgba(120, 160, 220, 0.25)';
  target.lineWidth = Math.max(1, target.canvas.width / 900);
  const step = target.canvas.width / 26;
  for (let x = -target.canvas.height; x < target.canvas.width; x += step) {
    target.beginPath();
    target.moveTo(x, 0);
    target.lineTo(x + target.canvas.height, target.canvas.height);
    target.stroke();
  }
  const size = Math.round(target.canvas.width / 26);
  target.fillStyle = 'rgba(200, 220, 255, 0.72)';
  target.font = `600 ${size}px ui-monospace, Menlo, monospace`;
  target.textAlign = 'center';
  target.fillText('MEDIA OFFLINE', target.canvas.width / 2, target.canvas.height / 2);
  target.font = `400 ${Math.round(size * 0.62)}px ui-monospace, Menlo, monospace`;
  target.fillText(String(label).slice(0, 44), target.canvas.width / 2, target.canvas.height / 2 + size);
  target.restore();
}

export function createRenderer(canvas, model, options = {}) {
  const resolveSrc = options.resolveSrc ?? ((item) => item.src);
  const { width, height } = model;
  const ctx = canvas.getContext('2d', { alpha: false });
  canvas.width = width;
  canvas.height = height;

  const elements = new Map();
  const transitionFrom = makeCanvas(width, height);
  const transitionTo = makeCanvas(width, height);
  const transitionOut = makeCanvas(width, height);
  const content = makeCanvas(width, height);
  const graded = makeCanvas(width, height);
  const keyScratch = makeCanvas(2, 2);
  const look = createLookPipeline({ width, height });

  function resolvedSrc(item) {
    try {
      return resolveSrc(item) ?? null;
    } catch {
      return null;
    }
  }

  function elementFor(item) {
    const src = resolvedSrc(item);
    if (!src) return null;

    const cached = elements.get(item.id);
    if (cached && cached.dataset.msrc === src) return cached;
    if (cached instanceof HTMLVideoElement) {
      cached.pause();
      cached.removeAttribute('src');
      cached.load();
    }

    let el = null;
    if (item.kind === 'video') {
      el = document.createElement('video');
      el.playsInline = true;
      el.muted = true;
      el.preload = 'auto';
      el.crossOrigin = 'anonymous';
      el.src = src;
      el.load();
    } else if (item.kind === 'image') {
      el = new Image();
      el.crossOrigin = 'anonymous';
      el.src = src;
      el.decode?.().catch(() => {});
    }
    if (el) {
      el.dataset.msrc = src;
      elements.set(item.id, el);
    }
    return el;
  }

  function isReady(el) {
    if (el instanceof HTMLVideoElement) return el.readyState >= 2 && el.videoWidth > 0;
    return el.complete && el.naturalWidth > 0;
  }

  // Warm every source up front. Without this, the first time a clip becomes
  // visible its image/video is still decoding, so a transition can reveal black.
  for (const item of model.mediaById.values()) elementFor(item);

  function syncVideo(el, clip, t, playing) {
    const local = Math.min(Math.max(t - clip.start, 0), clip.duration);
    const target = sourceTimeAt(clip, local) / 1000;

    // A freeze holds one frame: never play, always seek to the same instant.
    if (clip.freeze) {
      if (!el.paused) el.pause();
      if (Math.abs(el.currentTime - target) > 0.02) el.currentTime = Math.max(0, target);
      return;
    }

    const speed = clipSpeedAt(clip, local);

    // Browsers cannot play a video backwards. Reverse clips are stepped frame by
    // frame instead, which is exact when paused, scrubbing or exporting.
    if (playing && !clip.loop && !clip.reverse) {
      if (el.paused) el.play().catch(() => {});
      el.playbackRate = Math.min(16, Math.max(0.0625, speed));
      if (Math.abs(el.currentTime - target) > 0.18) el.currentTime = Math.max(0, target);
      return;
    }
    if (!el.paused) el.pause();
    if (Math.abs(el.currentTime - target) > 0.04) el.currentTime = Math.max(0, target);
  }

  function paintMedia(target, clip, t, playing) {
    const item = model.mediaById.get(clip.media);
    if (!item) return;
    const el = elementFor(item);
    if (!el || !isReady(el)) {
      drawOffline(target, clip, item);
      return;
    }
    if (item.kind === 'video') syncVideo(el, clip, t, playing);

    const props = sampleClipProps(clip, t - clip.start);
    const naturalWidth = el.videoWidth || el.naturalWidth || width;
    const naturalHeight = el.videoHeight || el.naturalHeight || height;

    const crop = clip.crop ?? { x: 0, y: 0, w: 1, h: 1 };
    const sourceWidth = Math.max(1, naturalWidth * crop.w);
    const sourceHeight = Math.max(1, naturalHeight * crop.h);
    const sourceX = naturalWidth * crop.x;
    const sourceY = naturalHeight * crop.y;

    const blurFill = clip.fit === 'blur';
    const fit = blurFill ? 'contain' : (clip.fit ?? 'cover');
    const rect = fitRect(sourceWidth, sourceHeight, width, height, fit);

    const flipX = clip.flip === 'horizontal' || clip.flip === 'both' ? -1 : 1;
    const flipY = clip.flip === 'vertical' || clip.flip === 'both' ? -1 : 1;

    target.save();
    target.translate(width / 2 + props.x * width, height / 2 + props.y * height);
    target.rotate((props.rotate * Math.PI) / 180);
    target.scale(props.scale * flipX, props.scale * flipY);

    if (blurFill) {
      // The clip itself contained, over a blurred cover of the same frame.
      const cover = fitRect(sourceWidth, sourceHeight, width, height, 'cover');
      target.save();
      if (typeof target.filter === 'string') target.filter = 'blur(48px) brightness(0.6) saturate(1.1)';
      try {
        target.drawImage(el, sourceX, sourceY, sourceWidth, sourceHeight, -cover.w / 2, -cover.h / 2, cover.w * 1.12, cover.h * 1.12);
      } catch {
        // still decoding
      }
      target.restore();
    }

    try {
      // We already translated to the canvas centre; draw around that origin.
      target.drawImage(el, sourceX, sourceY, sourceWidth, sourceHeight, -rect.w / 2, -rect.h / 2, rect.w, rect.h);
    } catch {
      // A video that is still decoding simply draws nothing this frame.
    }
    target.restore();
  }

  function drawContent(clip, t, playing) {
    const cctx = content.getContext('2d');
    resetContext(cctx, width, height);
    if (clip.type === 'text') drawTextClip(cctx, clip, model, t);
    else paintMedia(cctx, clip, t, playing);
    return content;
  }

  /**
   * Key, then effects, then grade, then mask: the order a colourist would work
   * in. Effects and grade run on the GPU in one pipeline; when WebGL is missing
   * the grade falls back to CSS filters and the effect stack is skipped rather
   * than silently drawing a wrong frame.
   */
  function applyLook(source, clip, time, playing) {
    let result = source;
    if (clip.key) applyChromaKey(result, keyScratch, clip.key, width, height);

    if (hasLook(clip)) {
      const rendered = look.available ? look.apply(result, clip, { time, playing }) : null;
      if (rendered) {
        result = rendered;
      } else if (clip.grade) {
        const gctx = graded.getContext('2d');
        resetContext(gctx, width, height);
        gctx.filter = gradeFilter(clip.grade);
        gctx.drawImage(result, 0, 0);
        gctx.filter = 'none';
        paintGradeOverlays(gctx, clip.grade, width, height);
        result = graded;
      }
    }

    if (clip.mask) paintMask(result, clip.mask, width, height);
    return result;
  }

  function roundedPath(target, x, y, w, h, radius) {
    const r = Math.max(0, Math.min(radius, w / 2, h / 2));
    target.beginPath();
    if (typeof target.roundRect === 'function') target.roundRect(x, y, w, h, r);
    else {
      target.moveTo(x + r, y);
      target.arcTo(x + w, y, x + w, y + h, r);
      target.arcTo(x + w, y + h, x, y + h, r);
      target.arcTo(x, y + h, x, y, r);
      target.arcTo(x, y, x + w, y, r);
      target.closePath();
    }
  }

  function compositeInto(target, clip, t, playing) {
    const props = sampleClipProps(clip, t - clip.start);
    if (props.opacity <= 0.002) return;

    const source = drawContent(clip, t, playing);
    const looked = applyLook(source, clip, t, playing);
    const overlay = clip.overlay;

    target.save();
    // Text handles its own opacity inside drawTextClip, including the
    // animations that fade letters individually.
    if (clip.type !== 'text') target.globalAlpha = props.opacity * (overlay?.opacity ?? 1);
    else if (overlay) target.globalAlpha = Math.max(0, Math.min(1, overlay.opacity ?? 1));
    if (clip.blend && clip.blend !== 'normal') target.globalCompositeOperation = clip.blend;

    if (overlay) {
      const dx = (overlay.x ?? 0.04) * width;
      const dy = (overlay.y ?? 0.04) * height;
      const dw = (overlay.width ?? 0.38) * width;
      const dh = (overlay.height ?? 0.38) * height;
      const radius = overlay.radius ?? 0;
      if ((overlay.shadow ?? 0) > 0.001) {
        // Shadow lives outside the clip path, so paint it before clipping.
        target.save();
        target.globalAlpha = 1;
        target.shadowColor = `rgba(0, 0, 0, ${Math.min(1, overlay.shadow)})`;
        target.shadowBlur = overlay.shadowBlur ?? 28;
        target.shadowOffsetY = Math.max(2, (overlay.shadowBlur ?? 28) * 0.25);
        target.fillStyle = 'rgba(0, 0, 0, 0.92)';
        roundedPath(target, dx, dy, dw, dh, radius);
        target.fill();
        target.restore();
      }
      target.save();
      roundedPath(target, dx, dy, dw, dh, radius);
      target.clip();
      target.drawImage(looked, dx, dy, dw, dh);
      target.restore();
      if ((overlay.borderWidth ?? 0) > 0) {
        target.save();
        target.strokeStyle = overlay.borderColor ?? '#FFFFFF';
        target.lineWidth = overlay.borderWidth;
        roundedPath(target, dx, dy, dw, dh, radius);
        target.stroke();
        target.restore();
      }
    } else {
      target.drawImage(looked, 0, 0);
    }
    target.restore();
  }

  function renderAt(t, options2 = {}) {
    const playing = Boolean(options2.playing);
    const time = Math.min(Math.max(t, 0), model.duration);

    resetContext(ctx, width, height);
    ctx.fillStyle = model.background;
    ctx.fillRect(0, 0, width, height);

    const soloed = model.visualTracks.some((track) => track.solo);
    for (const track of model.visualTracks) {
      if (track.hidden) continue;
      if (soloed && !track.solo) continue;
      const transition = transitionAt(track, time);
      if (transition) {
        const fromCtx = transitionFrom.getContext('2d');
        const toCtx = transitionTo.getContext('2d');
        resetContext(fromCtx, width, height);
        resetContext(toCtx, width, height);
        if (transition.from) compositeInto(fromCtx, transition.from, time, playing);
        compositeInto(toCtx, transition.clip, time, playing);

        const outCtx = transitionOut.getContext('2d');
        resetContext(outCtx, width, height);
        paintTransition(outCtx, transition.spec, transition.p, transitionFrom, transitionTo, Boolean(transition.from), width, height);
        ctx.drawImage(transitionOut, 0, 0);
      } else {
        for (const clip of clipsAt(track, time)) compositeInto(ctx, clip, time, playing);
      }
    }
    return time;
  }

  /** Drop decoded sources so a relinked file is picked up on the next frame. */
  function invalidateMedia() {
    for (const el of elements.values()) {
      if (el instanceof HTMLVideoElement) {
        el.pause();
        el.removeAttribute('src');
        el.load();
      }
    }
    elements.clear();
    for (const item of model.mediaById.values()) elementFor(item);
  }

  function dispose() {
    invalidateMedia();
    elements.clear();
    look.dispose();
  }

  return { renderAt, dispose, invalidateMedia, width, height, canvas, model, lookAvailable: look.available };
}
