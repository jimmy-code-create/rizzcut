/**
 * test.html harness: verifies the library catalog against the schema enums,
 * draws every text preset and transition, and plays every synthesized sound.
 */

import { loadLibrary, mergeParams } from './timeline/library.js';
import { drawTextClip } from './render/text.js';
import { paintTransition } from './render/transitions.js';
import { renderSfx, soundLength } from './audio/sfx.js';

const TILE_WIDTH = 640;
const TILE_HEIGHT = 360;

const checksRoot = document.getElementById('checks');
const results = [];

function check(name, condition, detail = '') {
  results.push({ name, condition, detail });
  const line = document.createElement('div');
  line.className = condition ? 'pass' : 'fail';
  line.textContent = `${name}${detail ? ` — ${detail}` : ''}`;
  checksRoot.append(line);
}

const library = await loadLibrary();
const { assets, index, catalog } = library;

/* catalog integrity ------------------------------------------------------- */

check('index.json lists thirty-two assets', index.assets.length === 32, `got ${index.assets.length}`);
check('every index entry loaded', assets.length === index.assets.length, `${assets.length} files`);

const byCategory = (category) => assets.filter((asset) => asset.category === category);
check('eight text animations', byCategory('text-animation').length === 8);
check('eight transitions', byCategory('transition').length === 8);
check('sixteen sound effects', byCategory('sfx').length === 16);

for (const asset of assets) {
  const entry = asset.indexEntry;
  const mismatches = [];
  if (!entry) mismatches.push('no index entry');
  else {
    if (entry.id !== asset.id) mismatches.push('id');
    if (entry.name !== asset.name) mismatches.push('name');
    if (entry.category !== asset.category) mismatches.push('category');
    if (JSON.stringify(entry.tags) !== JSON.stringify(asset.tags)) mismatches.push('tags');
    if (JSON.stringify(entry.mood) !== JSON.stringify(asset.mood)) mismatches.push('mood');
    if (entry.duration?.default !== asset.duration?.default) mismatches.push('duration');
  }
  check(`${asset.id} matches its catalog entry`, mismatches.length === 0, mismatches.join(', '));

  const params = asset.params ?? [];
  const keys = new Set(params.map((param) => param.key));
  check(`${asset.id} has unique parameter keys`, keys.size === params.length);

  for (const param of params) {
    const inRange =
      param.type === 'enum'
        ? (param.options ?? []).includes(param.default)
        : param.type === 'boolean'
          ? typeof param.default === 'boolean'
          : typeof param.default === 'number' && param.default >= param.min && param.default <= param.max;
    check(`${asset.id}.${param.key} default is valid`, inRange);
  }
}

/* schema enum coverage ---------------------------------------------------- */

const schema = await fetch('schema/timeline.schema.json').then((res) => res.json());
const enumIds = new Set([
  ...schema.$defs.transitionIn.properties.asset.enum,
  ...schema.$defs.textAnimation.properties.asset.enum,
  ...schema.$defs.audioClip.properties.sound.properties.asset.enum,
]);
check('schema enums list thirty-two ids', enumIds.size === 32, [...enumIds].join(', '));
for (const id of enumIds) check(`schema enum ${id} resolves`, catalog.has(id));

/* table ------------------------------------------------------------------- */

const tbody = document.getElementById('library-list');
for (const asset of assets) {
  const row = document.createElement('tr');
  const params = asset.params ?? [];
  row.innerHTML = `
    <td class="id">${asset.id}</td>
    <td>${asset.category}</td>
    <td class="mood">${(asset.mood ?? []).join(', ')}</td>
    <td>${asset.duration?.default ?? '—'} ms</td>
    <td><div class="chips">${
      params.length
        ? params.map((param) => `<span class="chip">${param.key} = ${param.default}</span>`).join('')
        : '<span class="chip">no parameters</span>'
    }</div></td>
  `;
  tbody.append(row);
}

/* sound effects ----------------------------------------------------------- */

const soundsRoot = document.getElementById('sounds');
const soundOutput = document.createElement('output');
soundOutput.textContent = 'Click a sound to synthesize and play it.';
let audioContext = null;

for (const asset of byCategory('sfx')) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button';
  button.textContent = asset.name;
  button.addEventListener('click', async () => {
    try {
      audioContext ??= new (window.AudioContext || window.webkitAudioContext)();
      await audioContext.resume();
      const params = mergeParams(asset, {});
      const seconds = soundLength(asset.id, params);
      const offline = new OfflineAudioContext(2, Math.ceil(seconds * audioContext.sampleRate), audioContext.sampleRate);
      renderSfx(offline, offline.destination, asset.id, params);
      const buffer = await offline.startRendering();
      const source = audioContext.createBufferSource();
      source.buffer = buffer;
      source.connect(audioContext.destination);
      source.start();
      soundOutput.textContent = `${asset.id} · ${seconds.toFixed(2)} s · ${buffer.sampleRate} Hz`;
    } catch (error) {
      soundOutput.textContent = `${asset.id} failed: ${error.message}`;
    }
  });
  soundsRoot.append(button);
}
soundsRoot.append(soundOutput);

/* text animations ---------------------------------------------------------- */

const textRoot = document.getElementById('text-strips');
const textModel = { width: TILE_WIDTH, height: TILE_HEIGHT };

function demoTextClip(asset) {
  return {
    id: `demo-${asset.id}`,
    type: 'text',
    start: 0,
    duration: 2000,
    text: 'AN EDITOR THAT\nWRITES ITSELF',
    style: { font: 'condensed', size: 0.18, weight: 800, color: '#F5F2EA', align: 'center', lineHeight: 1 },
    box: { x: 0.5, y: 0.5, width: 0.9, valign: 'middle' },
    textIn: {
      id: asset.id,
      preset: asset.id.split('/').pop(),
      duration: 1000,
      params: mergeParams(asset, {}),
      asset,
    },
  };
}

function tile(label) {
  const canvas = document.createElement('canvas');
  canvas.width = TILE_WIDTH;
  canvas.height = TILE_HEIGHT;
  canvas.className = 'tile';
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0B0B12';
  ctx.fillRect(0, 0, TILE_WIDTH, TILE_HEIGHT);
  const caption = document.createElement('span');
  caption.className = 'chip';
  caption.textContent = label;
  return { canvas, ctx, caption };
}

for (const asset of byCategory('text-animation')) {
  const figure = document.createElement('figure');
  figure.className = 'tile-row';
  const heading = document.createElement('figcaption');
  heading.innerHTML = `<b>${asset.id}</b> — ${asset.summary}`;
  const strip = document.createElement('div');
  strip.className = 'strip';

  const clip = demoTextClip(asset);
  for (const progress of [0.3, 0.6, 0.95]) {
    const { canvas, ctx, caption } = tile(`${Math.round(progress * 100)}%`);
    drawTextClip(ctx, clip, textModel, progress * clip.textIn.duration);
    caption.textContent = `${Math.round(progress * 100)}% of ${clip.textIn.duration} ms`;
    const holder = document.createElement('div');
    holder.append(canvas, caption);
    strip.append(holder);
  }

  figure.append(heading, strip);
  textRoot.append(figure);
}

/* transitions -------------------------------------------------------------- */

function transitionCard(letter, background, foreground) {
  const canvas = document.createElement('canvas');
  canvas.width = TILE_WIDTH;
  canvas.height = TILE_HEIGHT;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, TILE_WIDTH, TILE_HEIGHT);
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  for (let x = 80; x < TILE_WIDTH; x += 80) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, TILE_HEIGHT);
    ctx.stroke();
  }
  ctx.fillStyle = foreground;
  ctx.font = '700 180px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter, TILE_WIDTH / 2, TILE_HEIGHT / 2);
  return canvas;
}

const transitionRoot = document.getElementById('transition-strip');
const cardA = transitionCard('A', '#241f3a', '#b9b4ff');
const cardB = transitionCard('B', '#c9ff5c', '#10160a');

for (const asset of byCategory('transition')) {
  const { canvas, ctx, caption } = tile(asset.id);
  paintTransition(
    ctx,
    { preset: asset.id.split('/').pop(), params: mergeParams(asset, {}) },
    0.5,
    cardA,
    cardB,
    true,
    TILE_WIDTH,
    TILE_HEIGHT,
  );
  caption.textContent = asset.id;
  const holder = document.createElement('div');
  holder.append(canvas, caption);
  transitionRoot.append(holder);
}

const failed = results.filter((result) => !result.condition);
const panel = document.getElementById('checks-panel');
const summary = document.getElementById('checks-summary');
summary.textContent = failed.length
  ? `${failed.length} of ${results.length} checks failed`
  : `All ${results.length} checks passed`;
if (failed.length) {
  summary.classList.add('is-error');
  panel.open = true;
  console.error('Failing checks:', failed);
} else {
  console.info(`All ${results.length} library checks passed.`);
}
document.title = `${failed.length ? `${failed.length} failing` : 'All passing'} — library self-test`;
