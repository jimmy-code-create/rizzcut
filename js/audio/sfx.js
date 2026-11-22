/**
 * Eight sound effects generated from oscillators and noise.
 *
 * The same functions run inside a live AudioContext and inside the
 * OfflineAudioContext the engine renders into a buffer, which is what lets a
 * short effect be scheduled at an exact time (and seeked into) without a file.
 */

const noiseCache = new WeakMap();

/** Deterministic white noise, so an exported file sounds the same twice. */
function noiseSource(ac, when, seconds) {
  let buffer = noiseCache.get(ac);
  if (!buffer) {
    const length = Math.floor(ac.sampleRate * 2);
    buffer = ac.createBuffer(1, length, ac.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 0x9e3779b9;
    for (let i = 0; i < length; i += 1) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      seed |= 0;
      data[i] = (seed / 2147483648) % 1;
    }
    noiseCache.set(ac, buffer);
  }
  const source = ac.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.start(when);
  source.stop(when + seconds + 0.05);
  return source;
}

function panner(ac, out, from, to, when, seconds) {
  if (typeof ac.createStereoPanner !== 'function') return out;
  const pan = ac.createStereoPanner();
  pan.pan.setValueAtTime(from, when);
  pan.pan.linearRampToValueAtTime(to, when + seconds);
  pan.connect(out);
  return pan;
}

function envelope(gain, when, points) {
  gain.gain.setValueAtTime(Math.max(0.0001, points[0][1]), when);
  for (let i = 1; i < points.length; i += 1) {
    const [at, value] = points[i];
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, value), when + at);
  }
}

/* -------------------------------------------------------------------------- */
/* presets                                                                    */
/* -------------------------------------------------------------------------- */

function whoosh(ac, out, params, when, seconds) {
  const pitch = params.pitch ?? 1;
  const air = params.air ?? 0.6;

  const source = noiseSource(ac, when, seconds);
  const band = ac.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.value = 0.7 + air * 2.5;
  band.frequency.setValueAtTime(260 * pitch, when);
  band.frequency.exponentialRampToValueAtTime(2600 * pitch, when + seconds * 0.72);
  band.frequency.exponentialRampToValueAtTime(700 * pitch, when + seconds);

  const gain = ac.createGain();
  envelope(gain, when, [
    [0, 0.0001],
    [seconds * 0.55, 0.9],
    [seconds, 0.0001],
  ]);

  const panned = panner(ac, out, -0.35, 0.35, when, seconds);
  source.connect(band);
  band.connect(gain);
  gain.connect(panned);
}

function pop(ac, out, params, when, seconds) {
  const pitch = params.pitch ?? 1;
  const snap = params.snap ?? 0.4;
  const length = Math.min(seconds, 1.2);

  const body = ac.createOscillator();
  body.type = 'sine';
  body.frequency.setValueAtTime(720 * pitch, when);
  body.frequency.exponentialRampToValueAtTime(396 * pitch, when + 0.09);

  const bodyGain = ac.createGain();
  envelope(bodyGain, when, [
    [0, 0.0001],
    [0.004, 0.7],
    [length, 0.0001],
  ]);
  body.connect(bodyGain);
  bodyGain.connect(out);
  body.start(when);
  body.stop(when + length + 0.02);

  const edge = ac.createOscillator();
  edge.type = 'triangle';
  edge.frequency.setValueAtTime(1440 * pitch, when);
  edge.frequency.exponentialRampToValueAtTime(820 * pitch, when + 0.06);
  const edgeGain = ac.createGain();
  envelope(edgeGain, when, [
    [0, 0.0001],
    [0.003, 0.175],
    [Math.min(length, 0.12), 0.0001],
  ]);
  edge.connect(edgeGain);
  edgeGain.connect(out);
  edge.start(when);
  edge.stop(when + Math.min(length, 0.12) + 0.02);

  if (snap > 0.001) {
    const click = noiseSource(ac, when, 0.02);
    const hp = ac.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2000;
    const clickGain = ac.createGain();
    envelope(clickGain, when, [
      [0, 0.0001],
      [0.001, snap * 0.5],
      [0.012, 0.0001],
    ]);
    click.connect(hp);
    hp.connect(clickGain);
    clickGain.connect(out);
  }
}

function hit(ac, out, params, when, seconds) {
  const tone = params.tone ?? 120;
  const decay = params.decay ?? 0.55;
  const punch = params.punch ?? 0.5;
  const length = Math.min(seconds, 2.5);

  const body = ac.createOscillator();
  body.type = 'sine';
  body.frequency.setValueAtTime(tone, when);
  body.frequency.exponentialRampToValueAtTime(Math.max(30, tone * 0.45), when + 0.12);

  const bodyGain = ac.createGain();
  envelope(bodyGain, when, [
    [0, 0.0001],
    [0.003, 1],
    [length * Math.max(0.1, decay), 0.0001],
  ]);
  body.connect(bodyGain);
  bodyGain.connect(out);
  body.start(when);
  body.stop(when + length + 0.02);

  const burstLength = Math.min(length, 0.18);
  const burst = noiseSource(ac, when, burstLength);
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(900, when);
  lp.frequency.exponentialRampToValueAtTime(200, when + burstLength);
  const burstGain = ac.createGain();
  envelope(burstGain, when, [
    [0, 0.0001],
    [0.002, punch * 0.6],
    [burstLength, 0.0001],
  ]);
  burst.connect(lp);
  lp.connect(burstGain);
  burstGain.connect(out);
}

function riser(ac, out, params, when, seconds) {
  const from = params.from ?? 180;
  const to = params.to ?? 900;
  const curve = params.curve ?? 0.6;
  const shape = 1 + curve * 2.5;
  const steps = 96;

  const curveFor = (low, high) => {
    const values = new Float32Array(steps);
    for (let i = 0; i < steps; i += 1) {
      const p = i / (steps - 1);
      values[i] = low * (high / low) ** (p ** shape);
    }
    return values;
  };

  const master = ac.createGain();
  envelope(master, when, [
    [0, 0.05],
    [seconds, 1],
  ]);
  // Hard cut in the last 30 ms: the drop that follows depends on it.
  master.gain.setValueAtTime(1, when + Math.max(0, seconds - 0.03));
  master.gain.linearRampToValueAtTime(0, when + seconds);

  const lowpass = ac.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.Q.value = 0.6;
  lowpass.frequency.setValueCurveAtTime(curveFor(300, 6000), when, seconds);

  for (const detune of [-9, 0, 9]) {
    const osc = ac.createOscillator();
    osc.type = 'sawtooth';
    osc.detune.value = detune;
    osc.frequency.setValueCurveAtTime(curveFor(from * (1 + detune / 900), to * (1 + detune / 900)), when, seconds);
    const level = ac.createGain();
    level.gain.value = 0.16;
    osc.connect(level);
    level.connect(lowpass);
    osc.start(when);
    osc.stop(when + seconds + 0.02);
  }

  const air = noiseSource(ac, when, seconds);
  const airBand = ac.createBiquadFilter();
  airBand.type = 'bandpass';
  airBand.Q.value = 1.4;
  airBand.frequency.setValueCurveAtTime(curveFor(from * 2, to * 2), when, seconds);
  const airGain = ac.createGain();
  envelope(airGain, when, [
    [0, 0.0001],
    [seconds, 0.35],
  ]);
  airGain.gain.linearRampToValueAtTime(0, when + seconds);
  air.connect(airBand);
  airBand.connect(airGain);
  airGain.connect(lowpass);

  lowpass.connect(master);
  master.connect(out);
}

function click(ac, out, params, when, seconds) {
  const pitch = params.pitch ?? 1;
  const snap = params.snap ?? 0.7;
  const length = Math.min(seconds, 0.25);

  const edge = ac.createOscillator();
  edge.type = 'triangle';
  edge.frequency.setValueAtTime(2400 * pitch, when);
  edge.frequency.exponentialRampToValueAtTime(1100 * pitch, when + 0.02);
  const edgeGain = ac.createGain();
  envelope(edgeGain, when, [
    [0, 0.0001],
    [0.002, 0.32],
    [Math.min(length, 0.06), 0.0001],
  ]);
  edge.connect(edgeGain);
  edgeGain.connect(out);
  edge.start(when);
  edge.stop(when + length + 0.02);

  const tick = noiseSource(ac, when, Math.min(length, 0.04));
  const hp = ac.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 1800 * pitch;
  const tickGain = ac.createGain();
  envelope(tickGain, when, [
    [0, 0.0001],
    [0.001, snap * 0.65],
    [Math.min(length, 0.028), 0.0001],
  ]);
  tick.connect(hp);
  hp.connect(tickGain);
  tickGain.connect(out);
}

function subDrop(ac, out, params, when, seconds) {
  const from = params.from ?? 130;
  const to = params.to ?? 34;
  const decay = params.decay ?? 0.7;
  const length = Math.min(seconds, 3);

  const body = ac.createOscillator();
  body.type = 'sine';
  body.frequency.setValueAtTime(from, when);
  body.frequency.exponentialRampToValueAtTime(Math.max(20, to), when + Math.min(length, 0.9));

  const bodyGain = ac.createGain();
  envelope(bodyGain, when, [
    [0, 0.0001],
    [0.006, 0.95],
    [Math.max(0.08, length * clamp01(decay)), 0.0001],
  ]);
  body.connect(bodyGain);
  bodyGain.connect(out);
  body.start(when);
  body.stop(when + length + 0.02);

  const grit = ac.createOscillator();
  grit.type = 'triangle';
  grit.frequency.setValueAtTime(from * 2.01, when);
  grit.frequency.exponentialRampToValueAtTime(Math.max(30, to * 1.5), when + Math.min(length, 0.55));
  const gritGain = ac.createGain();
  envelope(gritGain, when, [
    [0, 0.0001],
    [0.004, 0.12],
    [Math.min(length, 0.4), 0.0001],
  ]);
  grit.connect(gritGain);
  gritGain.connect(out);
  grit.start(when);
  grit.stop(when + Math.min(length, 0.45));
}

function shutter(ac, out, params, when, seconds) {
  const snap = params.snap ?? 0.6;
  const spacing = Math.min(0.18, (params.spacing ?? 70) / 1000);
  const bursts = [0, spacing];

  for (const offset of bursts) {
    const level = offset === 0 ? snap : snap * 0.55;
    const source = noiseSource(ac, when + offset, 0.055);
    const band = ac.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1600;
    band.Q.value = 0.9;
    const gain = ac.createGain();
    envelope(gain, when + offset, [
      [0, 0.0001],
      [0.0015, level],
      [0.045, 0.0001],
    ]);
    source.connect(band);
    band.connect(gain);
    gain.connect(out);
  }

  const body = ac.createOscillator();
  body.type = 'square';
  body.frequency.setValueAtTime(320, when);
  body.frequency.exponentialRampToValueAtTime(180, when + 0.05);
  const bodyGain = ac.createGain();
  envelope(bodyGain, when, [
    [0, 0.0001],
    [0.002, 0.08],
    [Math.min(seconds, 0.1), 0.0001],
  ]);
  body.connect(bodyGain);
  bodyGain.connect(out);
  body.start(when);
  body.stop(when + Math.min(seconds, 0.12));
}

function chime(ac, out, params, when, seconds) {
  const root = params.root ?? 523.25;
  const decay = params.decay ?? 1.6;
  const shimmer = params.shimmer ?? 0.5;
  const length = Math.min(seconds, 4);
  const partials = [
    { ratio: 1, level: 0.2, decay: 1 },
    { ratio: 2.01, level: 0.1, decay: 0.9 },
    { ratio: 2.76, level: 0.075, decay: 0.75 },
    { ratio: 4.07, level: 0.045 * (0.5 + shimmer), decay: 0.6 },
    { ratio: 5.43, level: 0.03 * shimmer, decay: 0.5 },
  ];

  for (const [i, partial] of partials.entries()) {
    if (partial.level <= 0.001) continue;
    const osc = ac.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = root * partial.ratio;
    osc.detune.value = (i - 2) * 1.5;
    const gain = ac.createGain();
    envelope(gain, when, [
      [0, 0.0001],
      [0.003 + i * 0.002, partial.level],
      [Math.max(0.05, length * 0.55 * partial.decay), 0.0001],
    ]);
    osc.connect(gain);
    gain.connect(out);
    osc.start(when);
    osc.stop(when + length + 0.02);
  }
}

function impact(ac, out, params, when, seconds) {
  const tone = params.tone ?? 92;
  const decay = params.decay ?? 0.5;
  const length = Math.min(seconds, 2.8);
  const body = ac.createOscillator();
  body.type = 'sine';
  body.frequency.setValueAtTime(tone, when);
  body.frequency.exponentialRampToValueAtTime(Math.max(24, tone * 0.3), when + 0.22);
  const gain = ac.createGain();
  envelope(gain, when, [[0, 0.0001], [0.004, 1], [Math.max(0.08, length * clamp01(decay)), 0.0001]]);
  body.connect(gain);
  gain.connect(out);
  body.start(when);
  body.stop(when + length + 0.02);

  const crack = noiseSource(ac, when, Math.min(0.24, length));
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(2400, when);
  lp.frequency.exponentialRampToValueAtTime(240, when + 0.2);
  const crackGain = ac.createGain();
  envelope(crackGain, when, [[0, 0.0001], [0.002, 0.55], [Math.min(0.2, length), 0.0001]]);
  crack.connect(lp);
  lp.connect(crackGain);
  crackGain.connect(out);
}

function noiseSweep(ac, out, params, when, seconds) {
  const from = params.from ?? 300;
  const to = params.to ?? 5000;
  const q = params.q ?? 1.1;
  const length = Math.min(seconds, 5);
  const source = noiseSource(ac, when, length);
  const band = ac.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.value = q;
  band.frequency.setValueAtTime(from, when);
  band.frequency.exponentialRampToValueAtTime(Math.max(40, to), when + length * 0.8);
  const gain = ac.createGain();
  envelope(gain, when, [[0, 0.0001], [length * 0.55, 0.7], [length, 0.0001]]);
  source.connect(band);
  band.connect(gain);
  gain.connect(out);
}

function vinyl(ac, out, params, when, seconds) {
  const crackle = params.crackle ?? 0.5;
  const length = Math.min(seconds, 5);
  const bed = noiseSource(ac, when, length);
  const hp = ac.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 1800;
  const bedGain = ac.createGain();
  bedGain.gain.value = 0.035 * crackle;
  bed.connect(hp);
  hp.connect(bedGain);
  bedGain.connect(out);
  for (let i = 0; i < 14; i += 1) {
    const at = when + (i * length) / 14 + (i % 3) * 0.013;
    const tick = noiseSource(ac, at, 0.012);
    const tickGain = ac.createGain();
    envelope(tickGain, at, [[0, 0.0001], [0.001, 0.1 + (i % 4) * 0.03 * crackle], [0.01, 0.0001]]);
    tick.connect(tickGain);
    tickGain.connect(out);
  }
}

function staticNoise(ac, out, params, when, seconds) {
  const rate = params.rate ?? 7;
  const length = Math.min(seconds, 5);
  const source = noiseSource(ac, when, length);
  const hp = ac.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 900;
  const gain = ac.createGain();
  const slices = Math.max(2, Math.round(length * rate));
  gain.gain.setValueAtTime(0.16, when);
  for (let i = 1; i <= slices; i += 1) {
    gain.gain.linearRampToValueAtTime(i % 2 ? 0.04 : 0.2, when + (i / slices) * length);
  }
  gain.gain.linearRampToValueAtTime(0.0001, when + length);
  source.connect(hp);
  hp.connect(gain);
  gain.connect(out);
}

function beep(ac, out, params, when, seconds) {
  const pitch = params.pitch ?? 880;
  const repeats = Math.max(1, Math.min(4, params.repeats ?? 2));
  const spacing = Math.min(0.3, (params.spacing ?? 140) / 1000);
  const length = Math.min(seconds, 1.5);
  for (let i = 0; i < repeats; i += 1) {
    const at = when + i * spacing;
    const osc = ac.createOscillator();
    osc.type = 'square';
    osc.frequency.value = pitch;
    const gain = ac.createGain();
    envelope(gain, at, [[0, 0.0001], [0.004, 0.13], [Math.min(0.075, length), 0.0001]]);
    osc.connect(gain);
    gain.connect(out);
    osc.start(at);
    osc.stop(at + Math.min(0.075, length) + 0.02);
  }
}

function laser(ac, out, params, when, seconds) {
  const from = params.from ?? 1800;
  const to = params.to ?? 140;
  const length = Math.min(seconds, 1.2);
  const osc = ac.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(from, when);
  osc.frequency.exponentialRampToValueAtTime(Math.max(30, to), when + length * 0.72);
  const gain = ac.createGain();
  envelope(gain, when, [[0, 0.0001], [0.003, 0.24], [length, 0.0001]]);
  osc.connect(gain);
  gain.connect(out);
  osc.start(when);
  osc.stop(when + length + 0.02);
}

function boom(ac, out, params, when, seconds) {
  const depth = params.depth ?? 46;
  const length = Math.min(seconds, 4);
  const osc = ac.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(depth * 2.2, when);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, depth), when + length * 0.5);
  const gain = ac.createGain();
  envelope(gain, when, [[0, 0.0001], [0.015, 1], [length, 0.0001]]);
  osc.connect(gain);
  gain.connect(out);
  osc.start(when);
  osc.stop(when + length + 0.02);
  const rumble = noiseSource(ac, when, length);
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 180;
  const rumbleGain = ac.createGain();
  rumbleGain.gain.value = 0.18;
  rumble.connect(lp);
  lp.connect(rumbleGain);
  rumbleGain.connect(out);
}

function snap(ac, out, params, when, seconds) {
  const pitch = params.pitch ?? 1;
  const length = Math.min(seconds, 0.8);
  const crack = noiseSource(ac, when, 0.045);
  const band = ac.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 2600 * pitch;
  band.Q.value = 0.8;
  const gain = ac.createGain();
  envelope(gain, when, [[0, 0.0001], [0.001, 0.8], [0.032, 0.0001]]);
  crack.connect(band);
  band.connect(gain);
  gain.connect(out);
  const thump = ac.createOscillator();
  thump.type = 'sine';
  thump.frequency.setValueAtTime(190 * pitch, when);
  thump.frequency.exponentialRampToValueAtTime(70 * pitch, when + 0.09);
  const thumpGain = ac.createGain();
  envelope(thumpGain, when, [[0, 0.0001], [0.003, 0.35], [Math.min(0.16, length), 0.0001]]);
  thump.connect(thumpGain);
  thumpGain.connect(out);
  thump.start(when);
  thump.stop(when + Math.min(0.18, length) + 0.02);
}

function clamp01(value) {
  return Math.max(0.05, Math.min(1, value));
}

/* -------------------------------------------------------------------------- */
/* public API                                                                 */
/* -------------------------------------------------------------------------- */

const PRESETS = {
  whoosh, pop, hit, riser, click, 'sub-drop': subDrop, shutter, chime,
  impact, 'noise-sweep': noiseSweep, vinyl, static: staticNoise, beep, laser, boom, snap,
};

/** Natural length in seconds for an asset + its effective parameters. */
export function soundLength(assetId, params = {}) {
  const preset = String(assetId).split('/').pop();
  const fallback = {
    whoosh: 900,
    pop: 300,
    hit: 900,
    riser: 3000,
    click: 180,
    'sub-drop': 1200,
    shutter: 450,
    chime: 1800,
    impact: 1100,
    'noise-sweep': 1600,
    vinyl: 2600,
    static: 1200,
    beep: 500,
    laser: 650,
    boom: 2200,
    snap: 350,
  }[preset] ?? 900;
  const ms = typeof params.length === 'number' ? params.length : fallback;
  return Math.max(0.05, Math.min(10, ms / 1000));
}

/**
 * Schedule one sound into `destination` at `when` (AudioContext seconds).
 * Works for live and offline contexts; unknown ids render silence.
 */
export function renderSfx(ac, destination, assetId, params = {}) {
  const preset = PRESETS[String(assetId).split('/').pop()];
  if (!preset) return;
  const seconds = soundLength(assetId, params);
  preset(ac, destination, params, Math.max(0, when(ac)), seconds);
}

/** Offline contexts start at 0; live ones schedule a hair in the future. */
function when(ac) {
  return ac instanceof OfflineAudioContext ? 0 : ac.currentTime + 0.02;
}
