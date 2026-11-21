/**
 * Device media.
 *
 * A file the user drops in never leaves the browser: it is wrapped in an object
 * URL and referenced from the timeline as `local://<name>`. The project JSON
 * therefore stays small and portable, and a project opened on another machine
 * shows an honest "Media offline" card with a Relink button in the bin instead of
 * silently drawing nothing.
 *
 * Images and short clips are probed once for their duration and natural size so a
 * newly dropped clip already knows how long it should be on the timeline.
 */

const slug = (name) => String(name ?? '')
  .toLowerCase()
  .replace(/\.[a-z0-9]{1,5}$/, '')
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 40) || 'media';

export function kindOf(file) {
  const type = file?.type ?? '';
  if (type.startsWith('video/')) return 'video';
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('audio/')) return 'audio';
  // Some systems hand over an empty MIME type; fall back to the extension.
  const ext = String(file?.name ?? '').split('.').pop()?.toLowerCase();
  if (['mp4', 'webm', 'mov', 'm4v', 'ogv', 'mkv'].includes(ext)) return 'video';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'svg', 'bmp'].includes(ext)) return 'image';
  if (['mp3', 'wav', 'm4a', 'aac', 'ogg', 'oga', 'flac', 'opus'].includes(ext)) return 'audio';
  return null;
}

function probeImage(url) {
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight, duration: 0 });
    image.onerror = () => resolve({ width: 0, height: 0, duration: 0 });
    image.src = url;
  });
}

function probeTimed(url, tagName) {
  return new Promise((resolve) => {
    const el = document.createElement(tagName);
    const done = (value) => {
      el.removeAttribute('src');
      el.load?.();
      resolve(value);
    };
    el.preload = 'metadata';
    el.onloadedmetadata = () => done({
      duration: Math.max(0, Math.round((el.duration || 0) * 1000)),
      width: el.videoWidth || 0,
      height: el.videoHeight || 0,
    });
    el.onerror = () => done({ duration: 0, width: 0, height: 0 });
    el.src = url;
  });
}

export function createMediaRegistry() {
  /** media id -> { file, url, width, height, duration } */
  const entries = new Map();

  function has(id) {
    return entries.has(id);
  }

  function urlFor(id) {
    return entries.get(id)?.url ?? null;
  }

  /**
   * The URL a media item should actually load from. `local://` items resolve to
   * this session's object URL, or null when the file has not been relinked.
   */
  function srcFor(item) {
    if (!item) return null;
    const src = String(item.src ?? '');
    if (!src.startsWith('local://')) return src || null;
    return entries.get(item.id)?.url ?? null;
  }

  function isLocal(item) {
    return String(item?.src ?? '').startsWith('local://');
  }

  function missing(item) {
    return isLocal(item) && !entries.has(item.id);
  }

  async function probe(file, url, kind) {
    if (kind === 'image') return probeImage(url);
    if (kind === 'video') return probeTimed(url, 'video');
    return probeTimed(url, 'audio');
  }

  /**
   * Turn File objects into media records ready for the document.
   * @returns {Promise<{items: object[], skipped: string[]}>}
   */
  async function importFiles(files) {
    const items = [];
    const skipped = [];
    for (const file of files) {
      const kind = kindOf(file);
      if (!kind) {
        skipped.push(file.name);
        continue;
      }
      const id = slug(file.name);
      const url = URL.createObjectURL(file);
      const probed = await probe(file, url, kind);
      const previous = entries.get(id);
      if (previous) URL.revokeObjectURL(previous.url);

      // Names can repeat; the caller makes ids unique before writing them.
      const existing = items.find((item) => item.id === id);
      const uniqueId = existing ? `${id}-${items.length}` : id;
      if (uniqueId !== id) {
        URL.revokeObjectURL(url);
        const renamed = URL.createObjectURL(file);
        entries.set(uniqueId, { file, url: renamed, ...probed });
        items.push({
          id: uniqueId,
          kind,
          src: `local://${file.name}`,
          name: file.name,
          duration: probed.duration,
          width: probed.width,
          height: probed.height,
        });
        continue;
      }

      entries.set(id, { file, url, ...probed });
      items.push({
        id,
        kind,
        src: `local://${file.name}`,
        name: file.name,
        duration: probed.duration,
        width: probed.width,
        height: probed.height,
      });
    }
    return { items, skipped };
  }

  /** Re-attach a file to an existing media id after a project is reopened. */
  async function relink(mediaId, file) {
    const kind = kindOf(file);
    if (!kind) return { ok: false, message: `${file.name} is not a video, image or audio file` };
    const url = URL.createObjectURL(file);
    const probed = await probe(file, url, kind);
    const previous = entries.get(mediaId);
    if (previous) URL.revokeObjectURL(previous.url);
    entries.set(mediaId, { file, url, ...probed });
    return { ok: true, kind, ...probed };
  }

  function forget(mediaId) {
    const entry = entries.get(mediaId);
    if (!entry) return;
    URL.revokeObjectURL(entry.url);
    entries.delete(mediaId);
  }

  function dispose() {
    for (const entry of entries.values()) URL.revokeObjectURL(entry.url);
    entries.clear();
  }

  return { importFiles, relink, forget, dispose, srcFor, urlFor, has, missing, isLocal };
}
