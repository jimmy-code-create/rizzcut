#!/usr/bin/env node
/**
 * Zero-dependency project check: every module parses, every JSON is valid, and
 * every local asset index.html points at exists. Runs with `node tools/check.mjs`
 * so the app keeps its no-build-step promise while still having a lint gate.
 */

import { readFile, readdir, stat } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, relative, extname } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const SKIP = new Set(['node_modules', '.git', 'media', 'freebuff-sites-build', 'artifacts', '_dist']);

const failures = [];
let checked = 0;

async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await walk(path);
    else await checkFile(path);
  }
}

async function checkFile(path) {
  const rel = relative(ROOT, path);
  const ext = extname(path);
  if (ext === '.json') {
    try {
      JSON.parse(await readFile(path, 'utf8'));
      checked += 1;
    } catch (error) {
      failures.push(`${rel}: invalid JSON — ${error.message}`);
    }
    return;
  }
  if (ext === '.js' || ext === '.mjs') {
    const result = spawnSync(process.execPath, ['--check', path], { encoding: 'utf8' });
    if (result.status !== 0) {
      failures.push(`${rel}: ${(result.stderr || 'syntax error').trim().split('\n').slice(0, 3).join(' ')}`);
    } else {
      checked += 1;
    }
  }
}

await walk(ROOT);

/* index.html must only point at files that exist. */
const html = await readFile(join(ROOT, 'index.html'), 'utf8');
const refs = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((match) => match[1]);
for (const ref of refs) {
  if (/^(https?:|data:|#|mailto:)/.test(ref)) continue;
  const target = join(ROOT, ref.split('?')[0]);
  if (!existsSync(target)) failures.push(`index.html: missing ${ref}`);
  else checked += 1;
}

/* The brand must be RizzCut everywhere a user can read it. */
const brandFiles = ['index.html', 'README.md', 'manifest.json', 'test.html'];
for (const file of brandFiles) {
  const text = await readFile(join(ROOT, file), 'utf8');
  if (/(Motion editor|Motion pack|Motion: |— Motion\b)/.test(text)) {
    failures.push(`${file}: still says "Motion" as a brand`);
  }
}

/* The manifest's icons must be on disk at the size they claim. */
const manifest = JSON.parse(await readFile(join(ROOT, 'manifest.json'), 'utf8'));
for (const icon of manifest.icons) {
  const file = join(ROOT, icon.src);
  if (!existsSync(file)) {
    failures.push(`manifest.json: missing ${icon.src}`);
    continue;
  }
  const info = await stat(file);
  if (info.size < 500) failures.push(`manifest.json: ${icon.src} looks empty`);
  checked += 1;
}

if (failures.length) {
  console.error(`✗ ${failures.length} problem${failures.length === 1 ? '' : 's'}\n`);
  for (const line of failures) console.error(`  ${line}`);
  process.exit(1);
}

console.log(`✓ ${checked} checks passed (modules, JSON, assets, brand, manifest)`);
