/**
 * The project bin. One tab lists what is in the sequence, the other is the
 * 24-asset library with live filters, parameter defaults and an apply action
 * that writes into the selected clip.
 */

import { icon } from './icons.js';

const CATEGORY = {
  'text-animation': { label: 'Text animations', icon: 'text' },
  transition: { label: 'Transitions', icon: 'transition' },
  sfx: { label: 'Sound effects', icon: 'wave' },
};

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'text-animation', label: 'Text' },
  { id: 'transition', label: 'Transitions' },
  { id: 'sfx', label: 'Sound' },
];

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const TAG = { text: 'T', video: 'V', image: 'I', audio: 'A' };

function clipName(clip, library, model) {
  if (clip.type === 'text') return String(clip.text).replace(/\n/g, ' / ');
  if (clip.type === 'audio') return clip.sound?.asset?.name ?? clip.sound?.id ?? 'Sound';
  return model?.mediaById?.get(clip.media)?.name ?? clip.media ?? clip.id;
}

export function createMediaPanel({
  root,
  library,
  onSelectClip,
  onSeek,
  onApplyAsset,
  onAddText,
  onImport,
  onAddMedia,
  onRelink,
  registry,
}) {
  let project = null;
  let model = null;
  let selection = null;
  let tab = 'project';
  let query = '';
  let filter = 'all';
  let detailId = null;

  root.replaceChildren();
  const wrap = el('div', 'media');

  const tools = el('div', 'media__tools');
  const search = el('label', 'search');
  search.innerHTML = `<span class="search__icon">${icon('search', 13)}</span>`;
  const searchInput = el('input');
  searchInput.type = 'search';
  searchInput.placeholder = 'Search project';
  searchInput.setAttribute('aria-label', 'Search project and library');
  search.append(searchInput);
  const importBtn = el('button', 'icon-btn icon-btn--accent');
  importBtn.type = 'button';
  importBtn.innerHTML = icon('drive', 14);
  importBtn.title = 'Import video, photo or audio from this device';
  importBtn.setAttribute('aria-label', 'Import media');
  importBtn.addEventListener('click', () => onImport?.());

  const add = el('button', 'icon-btn');
  add.type = 'button';
  add.innerHTML = icon('plus', 14);
  add.title = 'Add text at playhead';
  add.addEventListener('click', () => onAddText?.());
  tools.append(search, importBtn, add);

  const chips = el('div', 'media__chips');
  const chipButtons = new Map();
  for (const entry of FILTERS) {
    const button = el('button', 'chip-btn', entry.label);
    button.type = 'button';
    button.addEventListener('click', () => {
      filter = entry.id;
      detailId = null;
      syncChips();
      renderList();
      renderDetail();
    });
    chipButtons.set(entry.id, button);
    chips.append(button);
  }

  const scroll = el('div', 'media__scroll');
  const list = el('div', 'media__list');
  const detail = el('div', 'media__detail asset-detail');
  detail.hidden = true;
  // Detail sits first and sticks to the top: on a phone the list is long, so an
  // appended detail would open below the fold and look like nothing happened.
  scroll.append(detail, list);
  const foot = el('div', 'media__foot');
  wrap.append(tools, chips, scroll, foot);
  root.append(wrap);

  searchInput.addEventListener('input', () => {
    query = searchInput.value.trim().toLowerCase();
    detailId = null;
    renderList();
    renderDetail();
  });

  function syncChips() {
    for (const [id, button] of chipButtons) {
      button.classList.toggle('is-active', filter === id);
    }
  }

  function syncToolbar() {
    chips.hidden = tab !== 'library';
    searchInput.placeholder = tab === 'library' ? 'Search the library' : 'Search clips';
    if (tab === 'library') syncChips();
  }

  function matches(text) {
    return !query || String(text).toLowerCase().includes(query);
  }

  function renderProjectList() {
    if (!project) {
      list.append(el('p', 'media__empty', 'No project loaded.'));
      return;
    }

    if (!model || !model.tracks.some((track) => track.clips.length)) {
      const empty = el('div', 'media__empty');
      empty.append(el('p', null, 'The sequence is empty.'));
      const button = el('button', 'btn btn--sm btn--accent', 'Add a title');
      button.type = 'button';
      button.addEventListener('click', () => onAddText?.());
      empty.append(button);
      list.append(empty);
      return;
    }

    if (project.media?.length) {
      const group = el('div', 'bin-group');
      const head = el('div', 'bin-group__head');
      head.append(el('span', 'bin-group__name', 'Media'), el('span', 'bin-group__count', String(project.media.length)));
      group.append(head);

      for (const item of project.media) {
        if (!matches(`${item.name ?? ''} ${item.id} ${item.kind}`)) continue;
        const offline = registry?.missing?.(item) ?? false;
        const row = el('div', 'bin-item bin-item--media');
        row.title = offline
          ? `${item.name ?? item.id} — file not linked. Relink it to see it again.`
          : `${item.name ?? item.id} — click to add at the playhead`;

        const thumb = el('span', 'bin-thumb');
        thumb.dataset.kind = item.kind;
        const url = registry?.urlFor?.(item.id);
        const poster = registry?.posterFor?.(item.id);
        if (poster) {
          thumb.style.backgroundImage = `url("${poster}")`;
          thumb.classList.add('bin-thumb--poster');
        } else if (url && item.kind === 'image') {
          thumb.style.backgroundImage = `url("${url}")`;
          thumb.classList.add('bin-thumb--poster');
        } else if (url && item.kind === 'video') {
          // Until a poster is ready, show the first frame from the live URL.
          const video = document.createElement('video');
          video.src = url;
          video.muted = true;
          video.playsInline = true;
          video.preload = 'metadata';
          video.addEventListener('loadeddata', () => { try { video.currentTime = 0.1; } catch { /* ignore */ } });
          thumb.append(video);
        } else {
          thumb.innerHTML = icon(item.kind === 'audio' ? 'wave' : item.kind === 'video' ? 'film' : 'layers', 12);
        }

        const body = el('button', 'bin-item__body bin-item__body--button');
        body.type = 'button';
        body.append(el('strong', 'bin-item__name', item.name ?? item.id));
        const meta = [item.kind];
        if (item.duration) meta.push(`${(item.duration / 1000).toFixed(1)}s`);
        if (item.width && item.height) meta.push(`${item.width}×${item.height}`);
        if (offline) meta.push('offline — relink to see it');
        body.append(el('span', `bin-item__meta${offline ? ' is-warn' : ''}`, meta.join(' · ')));
        body.addEventListener('click', () => onAddMedia?.(item.id));

        row.append(thumb, body);
        if (offline) {
          const relink = el('button', 'btn btn--sm');
          relink.type = 'button';
          relink.textContent = 'Relink';
          relink.addEventListener('click', () => onRelink?.(item.id));
          row.append(relink);
        }
        group.append(row);
      }
      list.append(group);
    }

    for (const track of model.tracks) {
      const group = el('div', 'bin-group');
      const head = el('div', 'bin-group__head');
      const swatch = el('span', 'tl__swatch');
      swatch.dataset.type = track.type;
      head.append(swatch, el('span', 'bin-group__name', track.name), el('span', 'bin-group__count', String(track.clips.length)));
      group.append(head);

      if (!track.clips.length) {
        group.append(el('p', 'bin-group__empty', 'Empty'));
      }

      for (const clip of track.clips) {
        if (!matches(`${clipName(clip, library, model)} ${clip.id}`)) continue;
        const item = el('button', 'bin-item');
        item.type = 'button';
        if (selection?.clip.id === clip.id) item.classList.add('is-selected');
        const tag = el('span', 'bin-item__tag', TAG[clip.type] ?? 'C');
        tag.dataset.type = clip.type;
        const body = el('span', 'bin-item__body');
        body.append(el('strong', 'bin-item__name', clipName(clip, library, model)));
        const meta = [`${(clip.duration / 1000).toFixed(2)}s`, `@ ${(clip.start / 1000).toFixed(2)}s`];
        if (clip.textIn) meta.push(clip.textIn.asset?.name ?? 'entrance');
        if (clip.transition) meta.push(clip.transition.asset?.name ?? 'transition');
        if (clip.sound) meta.push(clip.sound.asset?.name ?? 'sound');
        body.append(el('span', 'bin-item__meta', meta.join(' · ')));
        item.append(tag, body);
        item.title = clip.id;
        item.addEventListener('click', () => {
          onSelectClip(clip.id);
          onSeek(clip.start);
        });
        group.append(item);
      }

      if (group.querySelectorAll('.bin-item').length || !track.clips.length) list.append(group);
    }

    if (!list.querySelector('.bin-item, .bin-group')) {
      list.append(el('p', 'media__empty', `No clips match “${searchInput.value.trim()}”.`));
    }
  }

  function renderLibraryList() {
    const groups = new Map();
    for (const asset of library.assets) {
      if (filter !== 'all' && asset.category !== filter) continue;
      if (!matches(`${asset.name} ${asset.id} ${asset.summary} ${(asset.tags ?? []).join(' ')}`)) continue;
      if (!groups.has(asset.category)) groups.set(asset.category, []);
      groups.get(asset.category).push(asset);
    }

    if (!groups.size) {
      list.append(el('p', 'media__empty', 'Nothing in the library matches that search.'));
      return;
    }

    for (const [category, assets] of groups) {
      const group = el('div', 'bin-group');
      const head = el('div', 'bin-group__head');
      const tile = el('span', 'bin-group__icon');
      tile.innerHTML = icon(CATEGORY[category].icon, 12);
      head.append(tile, el('span', 'bin-group__name', CATEGORY[category].label), el('span', 'bin-group__count', String(assets.length)));
      group.append(head);

      for (const asset of assets) {
        const item = el('button', 'asset-item');
        item.type = 'button';
        if (asset.id === detailId) item.classList.add('is-selected');
        const iconTile = el('span', 'asset-tile');
        iconTile.dataset.category = category;
        iconTile.innerHTML = icon(CATEGORY[category].icon, 14);
        const body = el('span', 'asset-item__body');
        body.append(el('strong', 'asset-item__name', asset.name));
        body.append(el('span', 'asset-item__meta', `${asset.duration?.default ?? '—'} ms · ${(asset.tags ?? []).slice(0, 3).join(', ')}`));
        item.append(iconTile, body);
        item.title = asset.summary;
        item.addEventListener('click', () => {
          detailId = detailId === asset.id ? null : asset.id;
          renderList();
          renderDetail();
        });
        group.append(item);
      }
      list.append(group);
    }
  }

  function renderList() {
    list.replaceChildren();
    syncToolbar();
    if (tab === 'library') renderLibraryList();
    else renderProjectList();
    renderFoot();
  }

  function renderFoot() {
    if (tab === 'library') {
      const counts = library.assets.reduce((acc, asset) => {
        acc[asset.category] = (acc[asset.category] ?? 0) + 1;
        return acc;
      }, {});
      foot.textContent = `${library.assets.length} assets · ${counts['text-animation'] ?? 0} text · ${counts.transition ?? 0} transitions · ${counts.sfx ?? 0} sounds`;
    } else {
      const tracks = project?.tracks.length ?? 0;
      const clips = model?.tracks.reduce((sum, track) => sum + track.clips.length, 0) ?? 0;
      foot.textContent = `${tracks} track${tracks === 1 ? '' : 's'} · ${clips} clip${clips === 1 ? '' : 's'}`;
    }
  }

  function renderDetail() {
    detail.replaceChildren();
    const asset = detailId ? library.byId.get(detailId) : null;
    detail.hidden = tab !== 'library' || !asset;
    if (!asset) return;

    const head = el('div', 'asset-detail__head');
    const tile = el('span', 'asset-tile asset-tile--lg');
    tile.dataset.category = asset.category;
    tile.innerHTML = icon(CATEGORY[asset.category].icon, 16);
    const title = el('div', 'asset-detail__title');
    title.append(el('strong', null, asset.name));
    title.append(el('span', null, `${CATEGORY[asset.category].label} · ${asset.duration?.default ?? '—'} ms`));
    head.append(tile, title);
    const close = el('button', 'icon-btn');
    close.type = 'button';
    close.innerHTML = icon('close', 13);
    close.title = 'Close details';
    close.addEventListener('click', () => {
      detailId = null;
      renderList();
      renderDetail();
    });
    head.append(close);
    detail.append(head);

    detail.append(el('p', 'asset-detail__summary', asset.summary));

    const tags = el('div', 'tags');
    for (const tag of asset.tags ?? []) tags.append(el('span', 'tag', tag));
    detail.append(tags);

    const params = asset.params ?? [];
    if (params.length) {
      const dl = el('dl', 'asset-params');
      for (const param of params) {
        const row = el('div');
        row.append(el('dt', null, param.label ?? param.key), el('dd', null, String(param.default)));
        dl.append(row);
      }
      detail.append(dl);
    }

    const action = el('button', 'btn btn--sm btn--accent asset-detail__action');
    action.type = 'button';
    const selectionType = selection?.clip.type ?? null;
    if (asset.category === 'text-animation') {
      action.innerHTML = icon('text', 13);
      action.append(el('span', null, 'Apply to selected text'));
      action.disabled = selectionType !== 'text';
    } else if (asset.category === 'transition') {
      action.innerHTML = icon('transition', 13);
      action.append(el('span', null, 'Apply as transition in'));
      action.disabled = !selectionType || selectionType === 'audio';
    } else {
      action.innerHTML = icon('plus', 13);
      action.append(el('span', null, 'Add at playhead'));
    }
    action.addEventListener('click', () => onApplyAsset(asset.id));
    detail.append(action);
  }

  return {
    setTab(next) {
      tab = next === 'library' ? 'library' : 'project';
      detailId = null;
      // A query belongs to the tab it was typed in. Carrying "word cascade"
      // into the project bin produces an unexplained empty list.
      query = '';
      searchInput.value = '';
      searchInput.placeholder = tab === 'library' ? 'Search the library' : 'Search clips';
      renderList();
      renderDetail();
    },
    getTab() {
      return tab;
    },
    refresh(next) {
      project = next.project;
      model = next.model;
      selection = next.selection ?? null;
      renderList();
      renderDetail();
    },
  };
}
