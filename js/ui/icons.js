/**
 * Hand-drawn 16px icons, inline SVG so the editor ships without an icon font
 * or a downloaded sprite. `mountIcons` fills every [data-icon] placeholder.
 */

const PATHS = {
  select: '<path d="M3.4 2.4 12.4 8.9 8.8 9.6 10.6 13.5 9 14.3 7.2 10.4 4.6 12.6Z"/>',
  text: '<path d="M3 3.5h10M8 3.5v9M5.6 12.5h4.8"/>',
  razor: '<path d="M4 2.8v6.4M12 2.8v6.4M4 9.2h8M8 9.2v4.2"/><path d="M6.6 12.1h2.8"/>',
  play: '<path d="M5.2 3.1v9.8L12.6 8Z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M4.6 3.2h2.2v9.6H4.6zM9.2 3.2h2.2v9.6H9.2z" fill="currentColor" stroke="none"/>',
  skipStart: '<path d="M4 3.2v9.6"/><path d="M12.4 3.5 5.9 8l6.5 4.5Z" fill="currentColor" stroke="none"/>',
  skipEnd: '<path d="M12 3.2v9.6"/><path d="M3.6 3.5 10.1 8l-6.5 4.5Z" fill="currentColor" stroke="none"/>',
  undo: '<path d="M5.8 4.2 3 7l2.8 2.8"/><path d="M3.4 7h5.3a3.4 3.4 0 0 1 0 6.8H6.6"/>',
  redo: '<path d="M10.2 4.2 13 7l-2.8 2.8"/><path d="M12.6 7H7.3a3.4 3.4 0 0 0 0 6.8h2.1"/>',
  plus: '<path d="M8 3.5v9M3.5 8h9"/>',
  minus: '<path d="M3.5 8h9"/>',
  search: '<circle cx="7" cy="7" r="3.7"/><path d="m10 10 3.2 3.2"/>',
  fit: '<path d="M3 5.8V3h2.8M13 5.8V3h-2.8M3 10.2V13h2.8M13 10.2V13h-2.8"/>',
  safe: '<path d="M2.6 3.5h10.8v9H2.6z" stroke-dasharray="2 2"/><path d="M5.3 6h5.4v4H5.3z" opacity=".55"/>',
  download: '<path d="M8 2.8v7.4M5 7.4l3 3 3-3M3.2 12.8h9.6"/>',
  copy: '<path d="M5.6 3.2h6.2v6.2"/><path d="M3.2 6.4h6.2v6.4H3.2z"/>',
  trash: '<path d="M3.4 4.6h9.2M6.2 4.6V3.2h3.6v1.4M4.6 4.6l.6 8.2h5.6l.6-8.2M6.6 7v3.6M9.4 7v3.6"/>',
  close: '<path d="m4 4 8 8M12 4l-8 8"/>',
  mute: '<path d="M3 6.2h2L8 3.6v8.8L5 9.8H3z"/><path d="m10.6 6 3 4M13.6 6l-3 4"/>',
  eye: '<path d="M1.8 8s2.4-4 6.2-4 6.2 4 6.2 4-2.4 4-6.2 4S1.8 8 1.8 8Z"/><circle cx="8" cy="8" r="1.7"/>',
  eyeOff: '<path d="M2.2 5.2C1.9 5.6 1.8 6 1.8 6s2.4 4 6.2 4c.8 0 1.6-.2 2.2-.4M5.2 3.4A7.4 7.4 0 0 1 8 3c3.8 0 6.2 4 6.2 4a10 10 0 0 1-2.2 2.4M3 2.6l10 10.8"/>',
  lock: '<rect x="3.4" y="7" width="9.2" height="6.2" rx="1.4"/><path d="M5.6 7V5.2a2.4 2.4 0 0 1 4.8 0V7"/>',
  unlock: '<rect x="3.4" y="7" width="9.2" height="6.2" rx="1.4"/><path d="M5.6 7V5.2a2.4 2.4 0 0 1 4.7-.8"/>',
  solo: '<circle cx="8" cy="8" r="4.4"/><circle cx="8" cy="8" r="1.4"/>',
  chevronDown: '<path d="m4 6.2 4 4 4-4"/>',
  chevronLeft: '<path d="M9.8 3.4 5.4 8l4.4 4.6"/>',
  chevronRight: '<path d="M6.2 3.4 10.6 8l-4.4 4.6"/>',
  film: '<path d="M2.6 3.4h10.8v9.2H2.6z"/><path d="M5 3.4v9.2M11 3.4v9.2M2.6 6h2.4M2.6 10h2.4M11 6h2.4M11 10h2.4"/>',
  wave: '<path d="M2.4 8h1.1M5.2 4.6v6.8M8 2.8v10.4M10.8 5.4v5.2M13.6 7h.8"/>',
  layers: '<path d="m8 2.8 5.4 3L8 8.8 2.6 5.8Z"/><path d="m3.2 8.6 4.8 2.7 4.8-2.7M3.2 11.2 8 13.9l4.8-2.7"/>',
  grid: '<path d="M3 3h4v4H3zM9 3h4v4H9zM3 9h4v4H3zM9 9h4v4H9z"/>',
  sliders: '<path d="M3 5.2h10M3 10.8h10"/><circle cx="6" cy="5.2" r="1.4" fill="currentColor" stroke="none"/><circle cx="10.4" cy="10.8" r="1.4" fill="currentColor" stroke="none"/>',
  transition: '<path d="M2 8h12M10.2 4.6 13.4 8l-3.2 3.4M5.8 4.6 2.6 8l3.2 3.4"/>',
  drive: '<path d="M2.8 9.2h10.4M4 9.2l1-4.6h6l1 4.6"/><circle cx="5.2" cy="11.4" r="1" fill="currentColor" stroke="none"/><circle cx="10.8" cy="11.4" r="1" fill="currentColor" stroke="none"/>',
  reset: '<path d="M3.2 8a4.8 4.8 0 1 1 1.5 3.5M3.4 4v3.6h3.6"/>',
  eye: '<path d="M1.8 8S4 4.3 8 4.3 14.2 8 14.2 8 12 11.7 8 11.7 1.8 8 1.8 8Z"/><circle cx="8" cy="8" r="1.7"/>',
  menu: '<path d="M2.5 4.4h11M2.5 8h11M2.5 11.6h11"/>',
  split: '<path d="M8 2.4v3.2M8 10.4v3.2M3 6.2h10M3 9.8h10" /><path d="M6.2 8h3.6"/>',
  captions: '<rect x="1.8" y="4" width="12.4" height="8" rx="2"/><path d="M6.6 7.2a1.6 1.6 0 1 0 0 1.6M11 7.2a1.6 1.6 0 1 0 0 1.6"/>',
  speed: '<circle cx="8" cy="8.6" r="4.6"/><path d="M8 8.6 10.4 6M6.2 2.4h3.6"/>',
  sparkle: '<path d="M8 2.2l1.5 4.1L13.6 8l-4.1 1.7L8 13.8 6.5 9.7 2.4 8l4.1-1.7Z"/>',
  music: '<circle cx="5.2" cy="11.2" r="2.2"/><circle cx="12" cy="9.6" r="1.8"/><path d="M7.4 11.2V4.2l6.4-1.4v6.8"/>',
  adjust: '<path d="M3 8h10"/><circle cx="6.2" cy="8" r="1.8"/><path d="M2.6 4.2h4M9.4 4.2h4M2.6 11.8h4M9.4 11.8h4"/>',
  tutorial: '<path d="M8 3 2.2 5.6 8 8.2l5.8-2.6Z"/><path d="M4.2 7v3.2c0 1 1.7 1.8 3.8 1.8s3.8-.8 3.8-1.8V7"/><path d="M13.8 5.8v3.4"/>',
  scissors: '<circle cx="4.2" cy="11.4" r="1.9"/><circle cx="4.2" cy="4.6" r="1.9"/><path d="M5.8 5.6 13.4 12M5.8 10.4 13.4 4"/>',
  folder: '<path d="M2 4.6h4l1.4 1.6H14v6.2H2Z"/>',
  volume: '<path d="M2.6 6.2h2.2L8 3.4v9.2L4.8 9.8H2.6z"/><path d="M10.4 6.2a2.6 2.6 0 0 1 0 3.6M12.4 4.6a5 5 0 0 1 0 6.8"/>',
  check: '<path d="m3.2 8.4 3 3 6.6-7"/>',
};

export function icon(name, size = 16) {
  const body = PATHS[name] ?? PATHS.select;
  return `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export function mountIcons(root = document) {
  for (const node of root.querySelectorAll('[data-icon]')) {
    const name = node.dataset.icon;
    if (!name || node.firstElementChild) continue;
    node.innerHTML = icon(name);
  }
}
