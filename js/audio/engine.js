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
  /** @param {(item: object) => string|null} [resolveSrc] maps a media item to a loadable URL */
  constructor(resolveSrc = null) {
    this.resolveSrc = resolveSrc;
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

  /** Three biquads plus a high-pass and an RMS-driven gate for one clip. */
  applyTone(source, clip, destination) {
    const ctx = this.ctx;
    let node = source;
    const eq = clip.eq ?? {};
    const bands = [
      ['lowshelf', 220, eq.low],
      ['peaking', 1100, eq.mid, 1],
      ['highshelf', 4200, eq.high],
    ];
    for (const [type, frequency, gain, q] of bands) {
      if (!gain) continue;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      filter.gain.value = Math.max(-12, Math.min(12, gain));
      if (q) filter.Q.value = q;
      node.connect(filter);
      node = filter;
    }
    const denoise = clip.denoise ?? {};
    if ((denoise.amount ?? 0) > 0 && (denoise.highpass ?? 0) > 20) {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = Math.min(400, (denoise.highpass ?? 80) * (0.55 + 0.45 * denoise.amount));
      hp.Q.value = 0.7;
      node.connect(hp);
      node = hp;
    }
    node.connect(destination);
  }

  /**
   * Downward expander: reads the buffer in 25 ms windows and pulls gain down
   * where the signal sits under the threshold. A real gate, not a low-pass.
   */
  applyGate(param, buffer, offset, when, duration, gate) {
    const strength = Math.max(0, Math.min(1, gate ?? 0));
    if (strength <= 0.001) return;
    const data = buffer.getChannelData(0);
    const rate = buffer.sampleRate;
    const step = 0.025;
    const steps = Math.max(2, Math.min(400, Math.ceil(duration / step)));
    const threshold = 0.006 + strength * 0.055;
    param.setValueAtTime(1, when);
    for (let i = 1; i <= steps; i += 1) {
      const at = offset + (i / steps) * duration;
      const start = Math.max(0, Math.floor(at * rate));
      const end = Math.min(data.length, start + Math.floor(rate * 0.03));
      let sum = 0;
      for (let s = start; s < end; s += 1) sum += data[s] * data[s];
      const rms = end > start ? Math.sqrt(sum / (end - start)) : 0;
      const open = rms > threshold;
      param.linearRampToValueAtTime(open ? 1 : Math.max(0.02, 1 - strength * 0.97), when + (i / steps) * duration);
    }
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
    const src = this.resolveSrc?.(item) ?? item.src;
    if (!src) throw new Error(`No file linked for ${item.name ?? item.id}`);
    const key = `${item.id}|${src}`;
    if (this.mediaBuffers.has(key)) return this.mediaBuffers.get(key);
    const res = await fetch(src);
    if (!res.ok) throw new Error(`Could not load ${item.name ?? item.src} (HTTP ${res.status})`);
    const data = await res.arrayBuffer();
    const buffer = await ctx.decodeAudioData(data);
    this.mediaBuffers.set(key, buffer);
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
    const soloed = model.audioTracks.some((track) => track.solo);
    for (const track of model.audioTracks) {
      if (track.muted || this.muted) continue;
      if (soloed && !track.solo) continue;

      const trackGain = this.ctx.createGain();
      trackGain.gain.value = clamp(track.volume ?? 1, 0, 2);
      trackGain.connect(this.master);

      for (const clip of track.clips) {
        if (clip.end <= fromMs) continue;
        const startMs = Math.max(clip.start, fromMs);
        if (startMs >= clip.end) continue;

        let buffer = clip.sound
          ? this.buffers.get(`${clip.sound.id}|${JSON.stringify(this.effectiveParams(clip))}|${this.ctx.sampleRate}`)
          : null;
        if (!buffer && clip.media) {
          const item = model.mediaById.get(clip.media);
          const src = item ? (this.resolveSrc?.(item) ?? item.src) : null;
          if (src) buffer = this.mediaBuffers.get(`${clip.media}|${src}`);
        }
        if (!buffer) continue;

        const localStart = startMs - clip.start;
        // A trimmed source starts that many ms into the file.
        const offset = ((clip.trimStart ?? 0) + localStart) / 1000;
        if (offset >= buffer.duration) continue;

        const when = now + 0.03 + (startMs - fromMs) / 1000;
        const window = (clip.end - startMs) / 1000;
        const duration = Math.min(window, buffer.duration - offset);
        if (duration <= 0.001) continue;

        const source = this.ctx.createBufferSource();
        source.buffer = buffer;

        const clipGain = this.ctx.createGain();
        this.applyEnvelope(clipGain.gain, clip, localStart, when, duration);

        const gateGain = this.ctx.createGain();
        this.applyGate(gateGain.gain, buffer, offset, when, duration, clip.denoise?.gate);

        this.applyTone(source, clip, clipGain);
        clipGain.connect(gateGain);
        gateGain.connect(trackGain);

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
