/**
 * Playback clock. It owns time and the requestAnimationFrame loop; it knows
 * nothing about rendering or audio, which keeps sync decisions in one place.
 */

import { clamp } from '../timeline/model.js';

export function createTransport({ duration, onTick, onEnded }) {
  let limit = duration;
  let time = 0;
  let playing = false;
  let frame = 0;
  let last = 0;

  function emit() {
    onTick?.(time, playing);
  }

  function loop(now) {
    if (!playing) return;
    const delta = now - last;
    last = now;
    time = Math.min(limit, time + Math.max(0, delta));
    emit();
    if (time >= limit) {
      playing = false;
      frame = 0;
      onEnded?.(time);
      return;
    }
    frame = requestAnimationFrame(loop);
  }

  return {
    get time() {
      return time;
    },
    get playing() {
      return playing;
    },
    play() {
      if (playing) return;
      if (time >= limit - 1) time = 0;
      playing = true;
      last = performance.now();
      frame = requestAnimationFrame(loop);
      emit();
    },
    pause() {
      if (!playing) return;
      playing = false;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      emit();
    },
    seek(ms) {
      time = clamp(ms, 0, limit);
      emit();
    },
    setDuration(ms) {
      limit = Math.max(1, ms);
      time = clamp(time, 0, limit);
      emit();
    },
    step(ms) {
      this.seek(time + ms);
    },
    dispose() {
      playing = false;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    },
  };
}
