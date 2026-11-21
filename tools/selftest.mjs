#!/usr/bin/env node
/**
 * Node self-test, no browser and no dependencies.
 *
 *   1. the library catalog and its twenty-four files agree with each other
 *   2. every library id named in the schema resolves to a file
 *   3. all three examples validate
 *   4. injected mistakes are rejected with a useful message
 *
 * Run: node tools/selftest.mjs
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { catalogFromAssets, formatValidation, validateProject } from '../js/timeline/validate.js';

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
expect('index declares twenty-four assets', index.assets.length === 24, `got ${index.assets.length}`);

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
expect('eight sound effects', counts.sfx === 8, JSON.stringify(counts));

const catalog = catalogFromAssets(assets);
expect('catalog resolves twenty-four ids', catalog.size === 24, `got ${catalog.size}`);

/* -------------------------------------------------------------------------- */
console.log('\nSchema enums');
/* -------------------------------------------------------------------------- */

const schema = await readJson('schema/timeline.schema.json');
const enumIds = new Set([
  ...schema.$defs.transitionIn.properties.asset.enum,
  ...schema.$defs.textAnimation.properties.asset.enum,
  ...schema.$defs.audioClip.properties.sound.properties.asset.enum,
]);
expect('schema names twenty-four assets', enumIds.size === 24, `got ${enumIds.size}`);
for (const id of enumIds) expect(`schema enum ${id} resolves to a file`, catalog.has(id));

/* -------------------------------------------------------------------------- */
console.log('\nExamples');
/* -------------------------------------------------------------------------- */

const exampleFiles = [
  'examples/01-promo-16x9.json',
  'examples/02-reel-9x16.json',
  'examples/03-motion-pack.json',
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
console.log(`\n${failures === 0 ? 'All checks passed.' : `${failures} check(s) failed.`}\n`);
process.exit(failures === 0 ? 0 : 1);
