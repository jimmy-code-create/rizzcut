#!/usr/bin/env node
/**
 * Node self-test, no browser and no dependencies.
 *
 *   1. the library catalog and its thirty-two files agree with each other
 *   2. every library id named in the schema resolves to a file
 *   3. all six examples validate
 *   4. injected mistakes are rejected with a useful message
 *
 * Run: node tools/selftest.mjs
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { catalogFromAssets, formatValidation, validateProject } from '../js/timeline/validate.js';
import { parseCaptions, timeToMs } from '../js/ui/captions-dialog.js';
import { OPERATIONS, applyOperations, describeProject } from '../js/ai/ops.js';
import { createDocument } from '../js/project/doc.js';
import { EFFECTS, EFFECT_TYPES, checkEffect, effectDefaults, packEffect } from '../js/render/effect-catalog.js';
import { buildLut, curveTable, hslToRgb, rgbToHsl } from '../js/render/grade.js';
import { LOOKS, activeLook, lookPatch } from '../js/render/looks.js';
import { MOTION_PRESETS, motionKeyframes } from '../js/render/motion.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = async (relative) => JSON.parse(await readFile(path.join(root, relative), 'utf8'));

let failures = 0;
const pass = (name) => console.log(`  ok    ${name}`);
const fail = (name, detail) => {
  failures += 1;
  console.error(`  FAIL  ${name}${detail ? `\n        ${detail}` : ''}`);
};
const expect = (name, condition, detail = '') => (condition ? pass(name) : fail(name, detail));

/* -------------------------------------------------------------------------- */
console.log('\nLibrary');
/* -------------------------------------------------------------------------- */

const index = await readJson('assets/library/index.json');
expect('index declares thirty-two assets', index.assets.length === 32, `got ${index.assets.length}`);

const assets = [];
for (const entry of index.assets) {
  const asset = await readJson(`assets/library/${entry.file}`);
  assets.push(asset);

  const problems = [];
  if (asset.id !== entry.id) problems.push('id');
  if (asset.name !== entry.name) problems.push('name');
  if (asset.category !== entry.category) problems.push('category');
  if (JSON.stringify(asset.tags) !== JSON.stringify(entry.tags)) problems.push('tags');
  if (JSON.stringify(asset.mood) !== JSON.stringify(entry.mood)) problems.push('mood');
  if (asset.duration?.default !== entry.duration?.default) problems.push('duration.default');

  const keys = new Set();
  for (const param of asset.params ?? []) {
    if (keys.has(param.key)) problems.push(`duplicate param ${param.key}`);
    keys.add(param.key);
    if (param.default === undefined) problems.push(`${param.key} has no default`);
    if (!['number', 'boolean', 'enum'].includes(param.type)) problems.push(`${param.key} has an unknown type`);
    if (param.type === 'number') {
      if (typeof param.default !== 'number') problems.push(`${param.key} default is not a number`);
      else if (param.default < param.min || param.default > param.max) problems.push(`${param.key} default is out of range`);
    }
    if (param.type === 'boolean' && typeof param.default !== 'boolean') problems.push(`${param.key} default is not a boolean`);
    if (param.type === 'enum' && !(param.options ?? []).includes(param.default)) problems.push(`${param.key} default is not an option`);
  }

  expect(`${asset.id} consistent with its index entry`, problems.length === 0, problems.join(', '));
}

const counts = assets.reduce((acc, asset) => ({ ...acc, [asset.category]: (acc[asset.category] ?? 0) + 1 }), {});
expect('eight text animations', counts['text-animation'] === 8, JSON.stringify(counts));
expect('eight transitions', counts.transition === 8, JSON.stringify(counts));
expect('sixteen sound effects', counts.sfx === 16, JSON.stringify(counts));

const catalog = catalogFromAssets(assets);
expect('catalog resolves thirty-two ids', catalog.size === 32, `got ${catalog.size}`);

/* -------------------------------------------------------------------------- */
console.log('\nSchema enums');
/* -------------------------------------------------------------------------- */

const schema = await readJson('schema/timeline.schema.json');
const enumIds = new Set([
  ...schema.$defs.transitionIn.properties.asset.enum,
  ...schema.$defs.textAnimation.properties.asset.enum,
  ...schema.$defs.audioClip.properties.sound.properties.asset.enum,
]);
expect('schema names thirty-two assets', enumIds.size === 32, `got ${enumIds.size}`);
for (const id of enumIds) expect(`schema enum ${id} resolves to a file`, catalog.has(id));
const schemaEffects = new Set(schema.$defs.visualEffects.properties.effects.items.properties.type.enum);
const missingEffectEnums = EFFECT_TYPES.filter((id) => !schemaEffects.has(id));
expect('the schema names every effect in the catalogue', missingEffectEnums.length === 0, `missing: ${missingEffectEnums.join(', ')}`);
expect('the schema lists no retired effect ids', [...schemaEffects].every((id) => EFFECT_TYPES.includes(id)), [...schemaEffects].filter((id) => !EFFECT_TYPES.includes(id)).join(', '));

/* -------------------------------------------------------------------------- */
console.log('\nExamples');
/* -------------------------------------------------------------------------- */

const exampleFiles = [
  'examples/01-promo-16x9.json',
  'examples/02-reel-9x16.json',
  'examples/03-motion-pack.json',
  'examples/04-effects-lab.json',
  'examples/05-ai-showcase.json',
  'examples/06-grading-lab.json',
];
const examples = new Map();
for (const file of exampleFiles) {
  const project = await readJson(file);
  examples.set(file, project);
  const result = validateProject(project, catalog);
  expect(`${file} validates`, result.ok, formatValidation(result, 6).join('\n        '));
  expect(`${file} produces no warnings`, result.warnings.length === 0, formatValidation({ errors: result.warnings }, 4).join('\n        '));
}

/* -------------------------------------------------------------------------- */
console.log('\nRejections');
/* -------------------------------------------------------------------------- */

const base = examples.get(exampleFiles[0]);
const clone = () => JSON.parse(JSON.stringify(base));

function rejects(name, mutate, needle) {
  const project = clone();
  mutate(project);
  const result = validateProject(project, catalog);
  const message = formatValidation(result, 3).join(' | ');
  const hit = !result.ok && message.includes(needle);
  expect(`rejects ${name}`, hit, hit ? '' : `expected an error containing "${needle}", got: ${message || 'no errors'}`);
}

rejects('an unknown root key', (p) => {
  p.colour = '#ffffff';
}, 'unknown property');

rejects('a text clip on an audio track', (p) => {
  p.tracks[0].type = 'audio';
}, 'not allowed');

rejects('a clip past the project end', (p) => {
  p.tracks[0].clips[0].duration = 12000;
}, 'runs to 12000 ms');

rejects('a duplicate clip id', (p) => {
  p.tracks[0].clips[1].id = 'hero';
}, 'duplicate clip id');

rejects('an unsorted keyframe list', (p) => {
  p.tracks[0].clips[0].keyframes.opacity.reverse();
}, 'sorted ascending');

rejects('an unknown library parameter', (p) => {
  p.tracks[1].clips[0].sound.params.pitchX = 1;
}, 'has no parameter');

rejects('an animation longer than its clip', (p) => {
  p.tracks[0].clips[1].animateIn.duration = 4000;
}, 'the clip is only');

rejects('an overlapping clip with no transition', (p) => {
  p.tracks[0].clips[2].start = 4000;
}, 'starts 1500 ms before');

rejects('a parameter of the wrong type', (p) => {
  p.tracks[1].clips[0].sound.params.pitch = 'high';
}, 'must be a number');

/* -------------------------------------------------------------------------- */
console.log('\nClip effects');
/* -------------------------------------------------------------------------- */

const effectProject = clone();
const hero = effectProject.tracks[0].clips[0];
hero.grade = { contrast: 0.2, saturation: -0.2, temperature: 0.3, vignette: 0.2, grain: 0.1, hue: 8 };
hero.mask = { shape: 'rect', x: 0, y: 0, w: 0.5, h: 1, feather: 0.05 };
hero.blend = 'screen';
hero.crop = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
hero.flip = 'horizontal';
hero.key = { color: '#00FF00', tolerance: 0.3, softness: 0.1, spill: 0.4 };
hero.keyframes = { ...(hero.keyframes ?? {}), rotate: [{ t: 0, v: 0 }, { t: 600, v: 45, ease: 'easeOut' }] };
const effectsResult = validateProject(effectProject, catalog);
expect('a clip with crop, grade, mask, key and blend validates', effectsResult.ok, formatValidation(effectsResult, 4).join(' | '));

rejects('a crop that leaves the source', (p) => {
  p.tracks[0].clips[0].crop = { x: 0.7, y: 0, w: 0.5, h: 0.5 };
}, 'x + w must not exceed 1');

rejects('an unknown grade property', (p) => {
  p.tracks[0].clips[0].grade = { sharpness: 1 };
}, 'unknown grade property');

rejects('a mask with two points', (p) => {
  p.tracks[0].clips[0].mask = { shape: 'polygon', x: 0, y: 0, w: 1, h: 1, points: [[0, 0], [1, 1]] };
}, '3 to 16');

rejects('a blend mode that does not exist', (p) => {
  p.tracks[0].clips[0].blend = 'vivid';
}, 'must be one of');

rejects('a keyframe for a property that cannot animate', (p) => {
  p.tracks[0].clips[0].keyframes.blur = [{ t: 0, v: 4 }];
}, 'unknown keyframe property');

const speedProject = clone();
speedProject.tracks[0].clips[0].keyframes = { speed: [{ t: 0, v: 0.5 }, { t: 900, v: 2 }] };
expect('a speed ramp validates', validateProject(speedProject, catalog).ok);

const layerProject = clone();
layerProject.tracks[0].hidden = true;
layerProject.tracks[0].locked = true;
layerProject.tracks[0].solo = true;
layerProject.tracks[0].clips[0].overlay = {
  x: 0.6, y: 0.62, width: 0.34, height: 0.34, radius: 16,
  borderColor: '#FFFFFF', borderWidth: 4, shadow: 0.4, shadowBlur: 30, opacity: 1,
};
const layerResult = validateProject(layerProject, catalog);
expect('layers, overlay and border validate', layerResult.ok, formatValidation(layerResult, 4).join(' | '));

rejects('an overlay that leaves the canvas', (p) => {
  p.tracks[0].clips[0].overlay = { x: 0.8, y: 0, width: 0.4, height: 0.4 };
}, 'x + width must not exceed 1');

rejects('a hidden flag that is not a boolean', (p) => {
  p.tracks[0].hidden = 'yes';
}, 'must be a boolean');

const textClip = clone().tracks.flatMap((track) => track.clips).find((clip) => clip.type === 'text');
const typeProject = clone();
const typeClip = typeProject.tracks.flatMap((track) => track.clips).find((clip) => clip.type === 'text');
typeClip.style.stroke = { color: '#05070C', width: 0.055 };
typeClip.style.shadow = { color: '#000000', blur: 12, x: 0, y: 6 };
typeClip.style.plate = { color: '#05070C', opacity: 0.62, padding: 0.06, radius: 18 };
const typeResult = validateProject(typeProject, catalog);
expect('text outline, shadow and plate validate', Boolean(textClip) && typeResult.ok, formatValidation(typeResult, 4).join(' | '));

rejects('a text outline that is too wide', (p) => {
  const clip = p.tracks.flatMap((track) => track.clips).find((item) => item.type === 'text');
  clip.style.stroke = { color: '#000000', width: 0.5 };
}, 'between 0 and 0.2');

const audioClip = clone().tracks.flatMap((track) => track.clips).find((clip) => clip.type === 'audio');
const audioProject = clone();
const audioTarget = audioProject.tracks.flatMap((track) => track.clips).find((clip) => clip.type === 'audio');
audioTarget.denoise = { amount: 0.6, highpass: 120, gate: 0.5 };
audioTarget.eq = { low: -3, mid: 2, high: 1.5 };
const audioResult = validateProject(audioProject, catalog);
expect('audio denoise and EQ validate', Boolean(audioClip) && audioResult.ok, formatValidation(audioResult, 4).join(' | '));

const layerDoc = createDocument({
  catalog,
  library: { byId: new Map(assets.map((asset) => [asset.id, asset])) },
});
layerDoc.load(clone(), 'layer-test');
expect('the document refuses a clip edit on a locked track', (() => {
  layerDoc.setTrackFlag('titles', 'locked', true);
  const blocked = layerDoc.updateClip('hero', { opacity: 0.5 });
  const allowed = layerDoc.setTrackFlag('titles', 'locked', false);
  return !blocked.ok && blocked.message.includes('locked') && allowed.ok;
})());
expect('the document toggles hidden and solo through setTrackFlag', (() => {
  const hidden = layerDoc.setTrackFlag('titles', 'hidden', true);
  const solo = layerDoc.setTrackFlag('titles', 'solo', true);
  const model = layerDoc.model.tracks.find((track) => track.id === 'titles');
  layerDoc.setTrackFlag('titles', 'hidden', false);
  layerDoc.setTrackFlag('titles', 'solo', false);
  return hidden.ok && solo.ok && model.hidden && model.solo;
})());
expect('the document refuses a prototype key in a clip patch', (() => {
  const result = layerDoc.updateClip('hero', JSON.parse('{"__proto__":{"polluted":true}}'));
  return !result.ok && /unsafe object key/.test(result.message) && ({}).polluted === undefined;
})());
expect('the document accepts an overlay and text treatment', layerDoc.updateClip('hero', {
  overlay: { x: 0.6, y: 0.6, width: 0.34, height: 0.34, borderWidth: 4, borderColor: '#FFFFFF' },
  style: { ...typeClip.style, stroke: { color: '#FFFFFF', width: 0.04 } },
}).ok);

rejects('a gate outside 0 to 1', (p) => {
  const clip = p.tracks.flatMap((track) => track.clips).find((item) => item.type === 'audio');
  clip.denoise = { amount: 0.5, highpass: 80, gate: 2 };
}, 'between 0 and 1');

const library = { byId: new Map(assets.map((asset) => [asset.id, asset])) };
const moveDoc = createDocument({ catalog, library });
const moveProject = clone();
const secondTitles = JSON.parse(JSON.stringify(moveProject.tracks.find((track) => track.type === 'text')));
secondTitles.id = 'titles-2';
secondTitles.name = 'Titles 2';
secondTitles.clips = [];
moveProject.tracks.push(secondTitles);
moveDoc.load(moveProject, 'move-test');
const moveResult = moveDoc.moveClipToTrack('hero', 'titles-2', 500);
expect('a text clip moves to another text track', moveResult.ok
  && moveDoc.raw.tracks.find((track) => track.id === 'titles-2').clips.some((clip) => clip.id === 'hero')
  && !moveDoc.raw.tracks.find((track) => track.id === 'titles').clips.some((clip) => clip.id === 'hero'));
expect('a clip cannot move to a different-type track', !moveDoc.moveClipToTrack('hero', 'sfx', 0).ok);
expect('one undo returns the clip to its original track', moveDoc.undo()
  && moveDoc.raw.tracks.find((track) => track.id === 'titles').clips.some((clip) => clip.id === 'hero')
  && !moveDoc.raw.tracks.find((track) => track.id === 'titles-2').clips.some((clip) => clip.id === 'hero'));

/* -------------------------------------------------------------------------- */
console.log('\nColour suite');
/* -------------------------------------------------------------------------- */

const gradeProject = clone();
const gradeClip = gradeProject.tracks[0].clips[0];
gradeClip.grade = {
  exposure: 0.4, brightness: 0.1, contrast: 0.2, saturation: -0.2, vibrance: 0.3,
  temperature: 0.25, tint: -0.1, hue: 8, highlights: -0.2, shadows: 0.2,
  whites: 0.1, blacks: -0.1, fade: 0.15, vignette: 0.3, grain: 0.2, clarity: 0.4,
};
gradeClip.curves = { master: [[0, 0], [0.4, 0.5], [1, 1]], r: [[0, 0.02], [1, 0.98]] };
gradeClip.wheels = { shadows: { x: -0.5, y: 0.3, l: 0 }, highlights: { x: 0.4, y: 0.2, l: 0.05 } };
gradeClip.hsl = { reds: { h: -8, s: 0.2, l: 0.05 } };
gradeClip.effects = [
  { type: 'blur', radius: 6 },
  { type: 'glow', amount: 0.8, radius: 18, threshold: 0.6 },
  { type: 'duotone', shadow: '#0B1E3A', highlight: '#FFD9A0', amount: 0.8, mix: 0.9 },
];
const gradeResult = validateProject(gradeProject, catalog);
expect('a full colour suite and effect stack validates', gradeResult.ok, formatValidation(gradeResult, 4).join(' | '));

expect(`the effect catalogue lists ${EFFECTS.length} effects`, EFFECTS.length === 45, `got ${EFFECTS.length}`);
expect('every effect id is unique', new Set(EFFECT_TYPES).size === EFFECT_TYPES.length);
expect('every effect declares defaults that pass its own checker', EFFECTS.every((effect) => checkEffect({
  type: effect.id, ...effectDefaults(effect.id),
}).length === 0));
expect('every effect packs finite shader uniforms', EFFECTS.every((effect) => {
  const packed = packEffect({ type: effect.id, ...effectDefaults(effect.id) });
  return packed && Number.isInteger(packed.shader) && packed.shader >= 0
    && [...packed.p, ...packed.q].every((value) => Number.isFinite(value));
}));
expect('effect shader ids are unique', new Set(EFFECTS.map((effect) => effect.shader)).size === EFFECTS.length);

expect('every look resolves to a patch', LOOKS.every((look) => look.id === 'original' || lookPatch(look.id) !== null));
const lookResults = LOOKS.filter((look) => look.id !== 'original').map((look) => {
  const project = clone();
  Object.assign(project.tracks[0].clips[0], lookPatch(look.id));
  return { id: look.id, result: validateProject(project, catalog) };
});
const badLooks = lookResults.filter((entry) => !entry.result.ok);
expect('every look writes a valid clip', badLooks.length === 0, badLooks.map((entry) => `${entry.id}: ${formatValidation(entry.result, 2).join(' | ')}`).join('\n        '));
const lookProject = clone();
Object.assign(lookProject.tracks[0].clips[0], lookPatch('teal-orange'));
expect('activeLook recognises a look it just applied', activeLook(lookProject.tracks[0].clips[0])?.id === 'teal-orange');

rejects('an effect type that does not exist', (p) => {
  p.tracks[0].clips[0].effects = [{ type: 'lens-flare' }];
}, 'unknown effect');

rejects('an effect parameter outside its range', (p) => {
  p.tracks[0].clips[0].effects = [{ type: 'blur', radius: 100 }];
}, 'between 0 and 40');

rejects('an unknown effect parameter', (p) => {
  p.tracks[0].clips[0].effects = [{ type: 'blur', radius: 4, wobble: 2 }];
}, 'unknown property');

rejects('more than eight effects', (p) => {
  p.tracks[0].clips[0].effects = Array.from({ length: 9 }, () => ({ type: 'grain', amount: 0.1 }));
}, 'at most 8');

rejects('a curve whose x runs backwards', (p) => {
  p.tracks[0].clips[0].curves = { master: [[0, 0], [0.8, 0.4], [0.2, 0.9]] };
}, 'x must increase');

rejects('a colour wheel outside its range', (p) => {
  p.tracks[0].clips[0].wheels = { shadows: { x: 1.4, y: 0 } };
}, 'between -1 and 1');

rejects('an unknown HSL band', (p) => {
  p.tracks[0].clips[0].hsl = { oranges: { h: 4 } };
}, 'unknown colour band');

const identityLut = buildLut({});
const lutIndex = (r, g, b) => (b * 33 * 33 + g * 33 + r) * 4;
const mid = lutIndex(16, 16, 16);
expect('an untouched clip produces a neutral LUT', Math.abs(identityLut[mid] - 128) <= 2, String(identityLut[mid]));
const greyLut = buildLut({ grade: { saturation: -1 } });
const red = lutIndex(32, 0, 0);
expect('saturation -1 renders a red as grey', Math.abs(greyLut[red] - greyLut[red + 1]) <= 2 && Math.abs(greyLut[red + 1] - greyLut[red + 2]) <= 2, [...greyLut.slice(red, red + 3)].join(','));
expect('the LUT is 33 cubed RGBA', identityLut.length === 33 * 33 * 33 * 4);
expect('a curve table keeps its endpoints', Math.abs(curveTable([[0, 0.1], [1, 0.9]])[0] - 0.1) < 1e-6);
expect('HSL round-trips a colour', (() => {
  const [r, g, b] = hslToRgb(0.62, 0.5, 0.45);
  const [h, s, l] = rgbToHsl(r, g, b);
  return Math.abs(h - 0.62) < 0.01 && Math.abs(s - 0.5) < 0.01 && Math.abs(l - 0.45) < 0.01;
})());

/* -------------------------------------------------------------------------- */
console.log('\nMotion presets');
/* -------------------------------------------------------------------------- */

expect(`the motion catalogue lists ${MOTION_PRESETS.length} presets`, MOTION_PRESETS.length >= 14);
expect('every preset builds keyframes for a 2 s clip', MOTION_PRESETS.every((preset) => {
  const built = motionKeyframes(preset.id, 2000);
  return built && Object.values(built).every((list) => list.length >= 2 && list.every((frame) => frame.t >= 0 && frame.t <= 2000));
}));
expect('push-in ends at 1.12 scale', motionKeyframes('push-in', 2000).scale.at(-1).v === 1.12);
expect('an unknown preset returns null', motionKeyframes('zoom-blast', 2000) === null);


/* -------------------------------------------------------------------------- */
console.log('\nAI operations');
/* -------------------------------------------------------------------------- */

const suiteOps = await readJson('examples/06-grading-ops.json');
const suiteGenerated = applyOperations(null, suiteOps, { catalog });
const suiteCommitted = await readJson('examples/06-grading-lab.json');
expect(
  'the colour suite is exactly what its operations produce',
  suiteGenerated.ok && JSON.stringify(suiteGenerated.project) === JSON.stringify(suiteCommitted),
  'run: node tools/ai.mjs apply examples/06-grading-ops.json --out examples/06-grading-lab.json',
);

const aiOps = await readJson('examples/05-ai-ops.json');
const generated = applyOperations(null, aiOps, { catalog });
expect('the operation file builds a valid project', generated.ok, JSON.stringify(generated.errors));
const committed = await readJson('examples/05-ai-showcase.json');
expect(
  'the committed showcase is exactly what those operations produce',
  generated.ok && JSON.stringify(generated.project) === JSON.stringify(committed),
  'run: node tools/ai.mjs apply examples/05-ai-ops.json --out examples/05-ai-showcase.json',
);

/** One pass over every documented operation, on a throwaway project. */
const coverage = [
  { op: 'newProject', name: 'Coverage', duration: 12000 },
  { op: 'addMedia', kind: 'video', src: 'local://footage.mp4', name: 'Footage', duration: 9000 },
  { op: 'addMedia', kind: 'image', src: 'assets/media/bg-iris.svg', name: 'Iris' },
  { op: 'addMedia', kind: 'audio', src: 'local://song.mp3', name: 'Song', duration: 20000 },
  { op: 'addMedia', kind: 'image', src: 'assets/media/bg-sweep.svg', name: 'Sweep', id: 'unused' },
  { op: 'removeMedia', media: 'unused' },
  { op: 'addTrack', type: 'text', id: 'titles', name: 'Titles' },
  { op: 'addTrack', type: 'text', id: 'scratch', name: 'Scratch' },
  { op: 'setTrack', track: 'scratch', name: 'Temp', volume: 1 },
  { op: 'removeTrack', track: 'scratch' },
  { op: 'addTrack', type: 'audio', id: 'sound', name: 'Sound', at: 99 },
  { op: 'addTrack', type: 'video', id: 'overlay', name: 'Overlay' },
  { op: 'addClip', track: 'overlay', media: 'footage', at: 0, duration: 4000, id: 'foot' },
  { op: 'updateClip', clipId: 'foot', patch: { grade: { contrast: 0.1 } } },
  { op: 'applyLook', clipId: 'foot', look: 'cinematic' },
  { op: 'setGrade', clipId: 'foot', grade: { contrast: 0.2, saturation: 0.1, vignette: 0.2 } },
  { op: 'setCurves', clipId: 'foot', curves: { master: [[0, 0], [1, 1]] } },
  { op: 'setWheels', clipId: 'foot', wheels: { shadows: { x: 0.1, y: 0.1, l: 0 } } },
  { op: 'setHsl', clipId: 'foot', hsl: { blues: { h: 5, s: 0.1, l: 0 } } },
  { op: 'setEffects', clipId: 'foot', effects: [{ type: 'glow', amount: 0.4 }] },
  { op: 'addEffect', clipId: 'foot', type: 'vhs', params: { amount: 0.3 } },
  { op: 'removeEffect', clipId: 'foot', index: 0 },
  { op: 'motionPreset', clipId: 'foot', preset: 'push-in' },
  { op: 'setSpeed', clipId: 'foot', speed: 1.5 },
  { op: 'setKeyframes', clipId: 'foot', property: 'speed', points: [{ t: 0, v: 0.5 }, { t: 1000, v: 2 }] },
  { op: 'removeKeyframe', clipId: 'foot', property: 'speed', t: 0 },
  { op: 'clearKeyframes', clipId: 'foot', property: 'speed' },
  { op: 'setKeyframes', clipId: 'foot', property: 'opacity', points: [{ t: 0, v: 0 }, { t: 500, v: 1 }] },
  { op: 'splitClip', clipId: 'foot', at: 2000 },
  { op: 'trimClip', clipId: 'foot-b', start: 2100, end: 3500 },
  { op: 'freezeClip', clipId: 'foot-b', at: 3000 },
  { op: 'reverseClip', clipId: 'foot-b-b' },
  { op: 'duplicateClip', clipId: 'foot-b-b', at: 4000 },
  { op: 'moveClip', clipId: 'foot-b-b-copy', start: 5000 },
  { op: 'removeClip', clipId: 'foot-b-b-copy' },
  { op: 'detachAudio', clipId: 'foot' },
  { op: 'addClip', track: 'titles', text: 'Coverage', at: 500, duration: 2500, id: 'title' },
  { op: 'setAnimation', clipId: 'title', asset: 'text/pop-in' },
  { op: 'setTransition', clipId: 'title', asset: 'transition/fade' },
  { op: 'addCaptions', cues: [{ start: 3000, end: 4500, text: 'A caption' }] },
  { op: 'addClip', track: 'sound', sound: { asset: 'sfx/whoosh' }, at: 6000, duration: 600, id: 'whoosh' },
  { op: 'orderTracks', order: ['video', 'overlay', 'titles', 'sound', 'captions'] },
  { op: 'fitDuration' },
  { op: 'setProject', aspect: '9:16' },
];

const coverageResult = applyOperations(null, coverage, { catalog });
expect('one operation of every kind applies cleanly', coverageResult.ok, JSON.stringify(coverageResult.errors));
const used = new Set(coverage.map((entry) => entry.op));
const missing = OPERATIONS.map((entry) => entry.name).filter((name) => !used.has(name));
expect(`the coverage pass exercises all ${OPERATIONS.length} operations`, missing.length === 0, `missing: ${missing.join(', ')}`);

const coverProject = coverageResult.project;
const findCoverClip = (id) => {
  for (const track of coverProject.tracks) {
    const clip = track.clips.find((item) => item.id === id);
    if (clip) return clip;
  }
  return null;
};
expect('split moved the source offset forward', findCoverClip('foot-b')?.trimStart > 0, JSON.stringify(findCoverClip('foot-b')));
expect('freeze and reverse survive the split', Boolean(findCoverClip('foot-b-b')?.freeze && findCoverClip('foot-b-b')?.reverse));
expect('detach audio made an audio clip and muted the video', findCoverClip('foot')?.muted === true && coverProject.tracks.some((track) => track.clips.some((clip) => clip.type === 'audio' && clip.media === 'footage-audio')));
expect('captions created their own text track', coverProject.tracks.some((track) => track.id === 'captions' && track.clips.length === 1));

const beforeBad = JSON.stringify(coverProject);
const badEdit = applyOperations(coverProject, [{ op: 'addClip', track: 'overlay', media: 'iris', at: 1000, duration: 1000 }], { catalog });
expect('an overlapping clip is refused with the operation index', !badEdit.ok && badEdit.errors[0].op === 0 && /busy/.test(badEdit.errors[0].message), JSON.stringify(badEdit.errors));
expect('a failed list changes nothing', JSON.stringify(coverProject) === beforeBad);

const layeredSound = applyOperations(coverProject, [{ op: 'addClip', track: 'sound', sound: { asset: 'sfx/click' }, at: 6000, duration: 500 }], { catalog });
expect('sounds layer freely on one track', layeredSound.ok, JSON.stringify(layeredSound.errors));
const retoneSound = applyOperations(coverProject, [{ op: 'updateClip', clipId: 'whoosh', patch: { denoise: { amount: 0.6, highpass: 120, gate: 0.5 }, eq: { low: -2, mid: 1, high: 2 } } }], { catalog });
expect('an overlapped sound can still be retoned', retoneSound.ok, JSON.stringify(retoneSound.errors));
const protoPatch = applyOperations(coverProject, [{
  op: 'updateClip', clipId: 'whoosh', patch: JSON.parse('{"__proto__":{"polluted":true}}'),
}], { catalog });
expect('a prototype key in a clip patch is refused', !protoPatch.ok && /unsafe object key/.test(protoPatch.errors[0].message), JSON.stringify(protoPatch.errors));
expect('a refused prototype patch does not pollute Object', ({}).polluted === undefined);

const unknownOp = applyOperations(coverProject, [{ op: 'make-it-pop' }], { catalog });
expect('an unknown operation names the alternatives', !unknownOp.ok && /unknown operation/.test(unknownOp.errors[0].message) && /addClip/.test(unknownOp.errors[0].message));

const summary = describeProject(coverProject);
expect('describe_project summarises tracks and clips', summary.tracks.length === coverProject.tracks.length && summary.clips.length > 0 && summary.clips.every((clip) => Number.isInteger(clip.start)));

/* -------------------------------------------------------------------------- */
console.log('\nCaptions');
/* -------------------------------------------------------------------------- */

const srt = '1\n00:00:01,000 --> 00:00:03,500\nHello there\n\n2\n00:00:04,000 --> 00:00:06,000\nSecond <i>line</i>\n';
const cues = parseCaptions(srt);
expect('parses two SRT cues', cues.length === 2, JSON.stringify(cues));
expect('cue times are milliseconds', cues[0]?.start === 1000 && cues[0]?.end === 3500, JSON.stringify(cues[0]));
expect('cue markup is stripped', cues[1]?.text === 'Second line', cues[1]?.text);
const vttCues = parseCaptions('WEBVTT\n\n00:01.000 --> 00:02.500 align:middle\nShort form\n');
expect('parses WebVTT mm:ss.mmm with settings', vttCues.length === 1 && vttCues[0].start === 1000 && vttCues[0].end === 2500, JSON.stringify(vttCues));
expect('timeToMs understands hours', timeToMs('01:02:03,250') === 3723250, String(timeToMs('01:02:03,250')));
expect('a file with no cues parses to nothing', parseCaptions('just some words').length === 0);

/* -------------------------------------------------------------------------- */
console.log(`\n${failures === 0 ? 'All checks passed.' : `${failures} check(s) failed.`}\n`);
process.exit(failures === 0 ? 0 : 1);
