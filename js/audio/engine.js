/**
 * Audio engine.
 *
 * Synthesized sounds are rendered once into an AudioBuffer through an
 * OfflineAudioContext, then played as normal buffer sources. That is what makes
 * seeking exact: a buffer can start from an offset, a live oscillator graph
 * cannot.
 *
 * The master bus also feeds a MediaStreamAudioDestinationNode, so the exporter
 * records exactly what the player hears.
 */

import { clamp, sampleKeyframes } from '../timeline/model.js';
import { renderSfx, soundLength } from './sfx.js';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.recordDestination = null;
    this.sources = [];
    this.buffers = new Map();
    this.mediaBuffers = new Map();
    this.muted = false;
  }

  async ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      return this.ctx;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) throw new Error('This browser has no Web Audio API');
    this.ctx = new Ctor({ latencyHint: 'interactive' });
    this.master = this.ctx.createGain();
    this.master.gain.value = 1;
    this.master.connect(this.ctx.destination);

    if (typeof this.ctx.createMediaStreamDestination === 'function') {
      this.recordDestination = this.ctx.createMediaStreamDestination();
      this.master.connect(this.recordDestination);
    }
    return this.ctx;
  }

  get stream() {
    return this.recordDestination ? this.recordDestination.stream : null;
  }

  /** Parameters a timeline clip actually asks for, including the clip-length stretch. */
  effectiveParams(clip) {
    const sound = clip.sound;
    const params = { ...sound.params };
    if (sound.asset?.implementation?.stretchToClip && !sound.explicit.has('length')) {
      params.length = clip.duration;
    }
    return params;
  }

  async bufferFor(clip) {
    const ctx = await this.ensure();
    const params = this.effectiveParams(clip);
    const key = `${clip.sound.id}|${JSON.stringify(params)}|${ctx.sampleRate}`;
    if (this.buffers.has(key)) return this.buffers.get(key);

    const seconds = soundLength(clip.sound.id, params);
    const frames = Math.max(1, Math.ceil(seconds * ctx.sampleRate));
    const OfflineCtor = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const offline = new OfflineCtor(2, frames, ctx.sampleRate);
    renderSfx(offline, offline.destination, clip.sound.id, params);
    const buffer = await offline.startRendering();
    this.buffers.set(key, buffer);
    return buffer;
  }

  async mediaBuffer(item) {
    const ctx = await this.ensure();
    if (this.mediaBuffers.has(item.id)) return this.mediaBuffers.get(item.id);
    const res = await fetch(item.src);
    if (!res.ok) throw new Error(`Could not load ${item.src} (HTTP ${res.status})`);
    const data = await res.arrayBuffer();
    const buffer = await ctx.decodeAudioData(data);
    this.mediaBuffers.set(item.id, buffer);
    return buffer;
  }

  /** Render every buffer a project needs. Safe to call repeatedly. */
  async prepare(model) {
    if (!model.audioTracks.length) return;
    await this.ensure();
    const jobs = [];
    for (const track of model.audioTracks) {
      for (const clip of track.clips) {
        if (clip.sound) jobs.push(this.bufferFor(clip));
        else if (clip.media) {
          const item = model.mediaById.get(clip.media);
          if (item) jobs.push(this.mediaBuffer(item));
        }
      }
    }
    await Promise.all(jobs).catch((err) => console.warn('Audio prepare failed:', err));
  }

  /** Schedule every audio clip at or after `fromMs`. Call prepare() first. */
  play(model, fromMs = 0) {
    if (!this.ctx) return;
    this.stop();

    const now = this.ctx.currentTime;
    for (const track of model.audioTracks) {
      if (track.muted || this.muted) continue;

      const trackGain = this.ctx.createGain();
      trackGain.gain.value = clamp(track.volume ?? 1, 0, 2);
      trackGain.connect(this.master);

      for (const clip of track.clips) {
        if (clip.end <= fromMs) continue;
        const startMs = Math.max(clip.start, fromMs);
        if (startMs >= clip.end) continue;

        const buffer = clip.sound
          ? this.buffers.get(`${clip.sound.id}|${JSON.stringify(this.effectiveParams(clip))}|${this.ctx.sampleRate}`)
          : this.mediaBuffers.get(clip.media);
        if (!buffer) continue;

        const localStart = startMs - clip.start;
        const offset = localStart / 1000;
        if (offset >= buffer.duration) continue;

        const when = now + 0.03 + (startMs - fromMs) / 1000;
        const window = (clip.end - startMs) / 1000;
        const duration = Math.min(window, buffer.duration - offset);
        if (duration <= 0.001) continue;

        const source = this.ctx.createBufferSource();
        source.buffer = buffer;

        const clipGain = this.ctx.createGain();
        this.applyEnvelope(clipGain.gain, clip, localStart, when, duration);

        source.connect(clipGain);
        clipGain.connect(trackGain);

        try {
          source.start(when, offset, duration);
        } catch {
          continue;
        }
        source.onended = () => {
          this.sources = this.sources.filter((s) => s !== source);
        };
        this.sources.push(source);
      }
    }
  }

  /**
   * Volume automation: keyframes, clip volume, fades and track volume in one
   * curve, sampled every 20 ms. Easing inside a keyframe is ignored for volume.
   */
  applyEnvelope(param, clip, localStartMs, when, seconds) {
    const steps = Math.max(2, Math.min(400, Math.ceil(seconds * 50)));
    const valueAt = (local) => {
      let value = clip.keyframes?.volume
        ? sampleKeyframes(clip.keyframes.volume, local, clip.volume ?? 1)
        : clip.volume ?? 1;

      const fadeIn = clip.fadeIn ?? 0;
      if (fadeIn > 0 && local < fadeIn) value *= local / fadeIn;
      const fadeOut = clip.fadeOut ?? 0;
      const remaining = clip.duration - local;
      if (fadeOut > 0 && remaining < fadeOut) value *= Math.max(0, remaining / fadeOut);

      return Math.max(0, Math.min(2, value));
    };

    param.setValueAtTime(valueAt(localStartMs), when);
    for (let i = 1; i <= steps; i += 1) {
      const local = localStartMs + (i / steps) * seconds * 1000;
      param.linearRampToValueAtTime(valueAt(local), when + (i / steps) * seconds);
    }
  }

  stop() {
    for (const source of this.sources) {
      try {
        source.stop();
      } catch {
        // already stopped
      }
    }
    this.sources = [];
  }

  async dispose() {
    this.stop();
    this.buffers.clear();
    this.mediaBuffers.clear();
    if (this.ctx) {
      await this.ctx.close().catch(() => {});
      this.ctx = null;
      this.master = null;
      this.recordDestination = null;
    }
  }
}
