/**
 * Frame renderer.
 *
 * One deterministic function: renderAt(t) draws the project at time t. Called
 * twice with the same t it produces the same pixels, which is what makes the
 * scrub bar and the export trustworthy.
 *
 * Each visual track is composited on its own layer so a transition can blend the
 * incoming and outgoing clips without disturbing the canvas background.
 */

import { drawTextClip } from './text.js';
import { paintTransition } from './transitions.js';
import { clipsAt, sampleClipProps, transitionAt } from '../timeline/model.js';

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

export function createRenderer(canvas, model) {
  const { width, height } = model;
  const ctx = canvas.getContext('2d', { alpha: false });
  canvas.width = width;
  canvas.height = height;

  const layers = new Map();
  const elements = new Map();
  const scratch = [
    Object.assign(document.createElement('canvas'), { width, height }),
    Object.assign(document.createElement('canvas'), { width, height }),
  ];

  function makeLayer() {
    const layer = document.createElement('canvas');
    layer.width = width;
    layer.height = height;
    return layer;
  }

  function layerFor(track) {
    if (!layers.has(track.id)) layers.set(track.id, makeLayer());
    return layers.get(track.id);
  }

  function elementFor(item) {
    if (elements.has(item.id)) return elements.get(item.id);
    let el = null;
    if (item.kind === 'video') {
      el = document.createElement('video');
      el.src = item.src;
      el.muted = true;
      el.playsInline = true;
      el.preload = 'auto';
      el.crossOrigin = 'anonymous';
      el.load();
    } else if (item.kind === 'image') {
      el = new Image();
      el.crossOrigin = 'anonymous';
      el.src = item.src;
    }
    if (el) {
      elements.set(item.id, el);
      // `complete` can be true before Chrome has decoded the pixels. Force it,
      // otherwise the first frame that reveals a still can be transparent.
      if (el instanceof HTMLImageElement) el.decode?.().catch(() => {});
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
    const trimStart = (clip.trimStart ?? 0) / 1000;
    const speed = clip.speed ?? 1;
    const target = trimStart + ((t - clip.start) / 1000) * speed;

    if (playing && !clip.loop) {
      if (el.paused) el.play().catch(() => {});
      el.playbackRate = speed;
      if (Math.abs(el.currentTime - target) > 0.15) el.currentTime = target;
      return;
    }
    if (!el.paused) el.pause();
    if (Math.abs(el.currentTime - target) > 0.04) el.currentTime = Math.max(0, target);
  }

  function paintMedia(target, clip, t, playing) {
    const props = sampleClipProps(clip, t - clip.start);
    if (props.opacity <= 0.002) return;

    const item = model.mediaById.get(clip.media);
    if (!item) return;
    const el = elementFor(item);
    if (!el || !isReady(el)) return;

    if (item.kind === 'video') syncVideo(el, clip, t, playing);

    const naturalWidth = el.videoWidth || el.naturalWidth || width;
    const naturalHeight = el.videoHeight || el.naturalHeight || height;

    target.save();
    target.globalAlpha = props.opacity;
    target.translate(width / 2 + props.x * width, height / 2 + props.y * height);
    target.rotate((props.rotate * Math.PI) / 180);
    target.scale(props.scale, props.scale);
    const rect = fitRect(naturalWidth, naturalHeight, width, height, clip.fit ?? 'cover');
    try {
      // We already translated to the canvas centre; draw around that origin.
      target.drawImage(el, -rect.w / 2, -rect.h / 2, rect.w, rect.h);
    } catch {
      // A video that is still decoding simply draws nothing this frame.
    }
    target.restore();
  }

  function paintClip(target, clip, t, playing) {
    if (clip.type === 'text') {
      drawTextClip(target, clip, model, t);
      return;
    }
    if (clip.type === 'video' || clip.type === 'image') {
      paintMedia(target, clip, t, playing);
    }
  }

  function renderAt(t, options = {}) {
    const playing = Boolean(options.playing);
    const time = Math.min(Math.max(t, 0), model.duration);

    resetContext(ctx, width, height);
    ctx.fillStyle = model.background;
    ctx.fillRect(0, 0, width, height);

    for (const track of model.visualTracks) {
      const layer = layerFor(track);
      const lctx = layer.getContext('2d');
      resetContext(lctx, width, height);

      const transition = transitionAt(track, time);
      if (transition) {
        const [fromLayer, toLayer] = scratch;
        const fromCtx = fromLayer.getContext('2d');
        const toCtx = toLayer.getContext('2d');
        resetContext(fromCtx, width, height);
        resetContext(toCtx, width, height);
        if (transition.from) paintClip(fromCtx, transition.from, time, playing);
        paintClip(toCtx, transition.clip, time, playing);
        paintTransition(lctx, transition.spec, transition.p, fromLayer, toLayer, Boolean(transition.from), width, height);
      } else {
        for (const clip of clipsAt(track, time)) paintClip(lctx, clip, time, playing);
      }

      ctx.drawImage(layer, 0, 0);
    }
    return time;
  }

  function dispose() {
    for (const el of elements.values()) {
      if (el instanceof HTMLVideoElement) {
        el.pause();
        el.removeAttribute('src');
        el.load();
      }
    }
    elements.clear();
    layers.clear();
  }

  return { renderAt, dispose, width, height, canvas, model };
}
