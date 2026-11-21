/**
 * Loads the asset library (index.json + one JSON per asset) and exposes the
 * parameter contract the timeline is validated against.
 *
 * Nothing here is bundled: the files are the library, so an asset can be read
 * and edited without touching JavaScript.
 */

import { catalogFromAssets } from './validate.js';

const cache = new Map();

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url} (HTTP ${res.status})`);
  return res.json();
}

/** Load index.json and every asset file it lists. Returns { index, assets, byId, catalog }. */
export async function loadLibrary(baseUrl = 'assets/library/') {
  const base = new URL(baseUrl, document.baseURI);
  if (!base.href.endsWith('/')) base.href += '/';

  if (cache.has(base.href)) return cache.get(base.href);

  const index = await fetchJson(new URL('index.json', base));
  if (!Array.isArray(index.assets)) throw new Error('assets/library/index.json has no "assets" array');

  const assets = await Promise.all(
    index.assets.map(async (entry) => {
      const asset = await fetchJson(new URL(entry.file, base));
      asset.indexEntry = entry;
      return asset;
    }),
  );

  const byId = new Map(assets.map((a) => [a.id, a]));
  const library = { index, assets, byId, catalog: catalogFromAssets(assets) };
  cache.set(base.href, library);
  return library;
}

/** Default parameter values declared by one asset. */
export function defaultParams(asset) {
  const out = {};
  for (const param of asset?.params ?? []) out[param.key] = param.default;
  return out;
}

/** Defaults with the timeline's overrides applied. Unknown keys are kept, the validator reports them. */
export function mergeParams(asset, overrides) {
  return { ...defaultParams(asset), ...(overrides ?? {}) };
}
