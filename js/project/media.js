/**
 * Device media.
 *
 * A file the user drops in never leaves the browser: it is wrapped in an object
 * URL and referenced from the timeline as `local://<name>`. The project JSON
 * therefore stays small and portable, and a project opened on another machine
 * shows an honest "Media offline" card with a Relink button in the bin instead of
 * silently drawing nothing.
 *
 * Import probes each file for duration and natural size, keeps a small poster
 * frame so the bin can show what the clip looks like, and reports a reason for
 * every file it cannot read instead of silently dropping it.
 */

const slug = (name) => String(name ?? '')
  .toLowerCase()
  .replace(/\.[a-z0-9]{1,5}$/, '')
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 40) || 'media';

const EXT_VIDEO = ['mp4', 'webm', 'mov', 'm4v', 'ogv', 'mkv'];
const EXT_IMAGE = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'svg', 'bmp'];
const EXT_AUDIO = ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'oga', 'flac', 'opus'];

export function kindOf(file) {
  const type = file?.type ?? '';
  if (type.startsWith('video/')) return 'video';
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('audio/')) return 'audio';
  // Some systems hand over an empty MIME type; fall back to the extension.
  const ext = String(file?.name ?? '').split('.').pop()?.toLowerCase();
  if (EXT_VIDEO.includes(ext)) return 'video';
  if (EXT_IMAGE.includes(ext)) return 'image';
  if (EXT_AUDIO.includes(ext)) return 'audio';
  return null;
}

function probeImage(url) {
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve({
      width: image.naturalWidth,
      height: image.naturalHeight,
      duration: 0,
      readable: true,
    });
    image.onerror = () => resolve({ width: 0, height: 0, duration: 0, readable: false });
    image.src = url;
  });
}

function probeTimed(url, tagName) {
  return new Promise((resolve) => {
    const item = document.createElement(tagName);
    let settled = false;
    let timer = null;
    const done = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      item.removeAttribute('src');
      item.load?.();
      resolve(value);
    };
    const report = () => {
      const seconds = item.duration;
      done({
        duration: Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : 0,
        width: item.videoWidth || 0,
        height: item.videoHeight || 0,
        readable: true,
      });
    };
    timer = setTimeout(() => done({ duration: 0, width: 0, height: 0, readable: false }), 8000);
    item.preload = 'metadata';
    item.onloadedmetadata = () => {
      if (Number.isFinite(item.duration) && item.duration > 0) {
        report();
        return;
      }
      // A WebM written by MediaRecorder (or any streamed file) reports an
      // Infinity duration until the browser reads to the end. Seeking past the
      // end forces it to scan and emit a real duration, which is what makes an
      // imported recording land on the timeline at its true length.
      item.ondurationchange = () => {
        if (Number.isFinite(item.duration) && item.duration > 0) report();
      };
      try {
        item.currentTime = 1e6;
      } catch {
        report();
      }
      setTimeout(() => {
        if (!settled) report();
      }, 1500);
    };
    item.onerror = () => {
      done({ duration: 0, width: 0, height: 0, readable: false });
    };
    try {
      item.src = url;
    } catch {
      done({ duration: 0, width: 0, height: 0, readable: false });
    }
  });
}

/** A 96 px JPEG of one frame, for the bin. Returns null when it cannot read. */
function drawPoster(source, width, height) {
  if (!width || !height) return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = Math.max(1, Math.round((96 * height) / width));
    const ctx = canvas.getContext('2d');
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.7);
  } catch {
    return null;
  }
}

function posterForSource(url, kind) {
  if (kind === 'image') {
    return new Promise((resolve) => {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.onload = () => resolve(drawPoster(image, image.naturalWidth, image.naturalHeight));
      image.onerror = () => resolve(null);
      image.src = url;
    });
  }
  if (kind !== 'video') return Promise.resolve(null);

  return new Promise((resolve) => {
    const video = document.createElement('video');
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      video.removeAttribute('src');
      video.load();
      resolve(value);
    };
    const timer = setTimeout(() => done(null), 4000);
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.crossOrigin = 'anonymous';
    video.addEventListener('loadeddata', () => {
      try {
        video.currentTime = Math.min(0.3, Math.max(0.05, (video.duration || 1) * 0.15));
      } catch {
        clearTimeout(timer);
        done(null);
      }
    }, { once: true });
    video.addEventListener('seeked', () => {
      clearTimeout(timer);
      done(drawPoster(video, video.videoWidth, video.videoHeight));
    }, { once: true });
    video.addEventListener('error', () => {
      clearTimeout(timer);
      done(null);
    }, { once: true });
    video.src = url;
  });
}

export function createMediaRegistry() {
  /** media id -> { file, url, width, height, duration, poster } */
  const entries = new Map();
  let posterListener = null;

  function has(id) {
    return entries.has(id);
  }

  function urlFor(id) {
    return entries.get(id)?.url ?? null;
  }

  function posterFor(id) {
    return entries.get(id)?.poster ?? null;
  }

  function fileFor(id) {
    return entries.get(id)?.file ?? null;
  }

  /** Called once whenever a poster arrives, so the bin can repaint itself. */
  function onPoster(listener) {
    posterListener = listener;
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

  async function probe(url, kind) {
    if (kind === 'image') return probeImage(url);
    if (kind === 'video') return probeTimed(url, 'video');
    return probeTimed(url, 'audio');
  }

  function uniqueId(base) {
    if (!entries.has(base)) return base;
    let suffix = 2;
    while (entries.has(`${base}-${suffix}`)) suffix += 1;
    return `${base}-${suffix}`;
  }

  /**
   * Turn File objects into media records ready for the document.
   * @param {File[]} files
   * @param {{ onProgress?: (done: number, total: number, name: string) => void }} options
   * @returns {Promise<{items: object[], skipped: {name: string, reason: string}[]}>}
   */
  async function importFiles(files, options = {}) {
    const list = [...files];
    const items = [];
    const skipped = [];
    let done = 0;

    for (const file of list) {
      done += 1;
      options.onProgress?.(done, list.length, file.name);
      const kind = kindOf(file);
      if (!kind) {
        skipped.push({ name: file.name, reason: 'not a video, image or audio file' });
        continue;
      }

      // Importing the same file twice should add another clip, not a second copy
      // of the media record (and never revoke the URL the first clip is using).
      const existing = [...entries.entries()].find(([, entry]) => entry.file
        && entry.file.name === file.name
        && entry.file.size === file.size);
      if (existing) {
        const [id, entry] = existing;
        items.push({
          id,
          kind,
          src: `local://${entry.file.name}`,
          name: entry.file.name,
          duration: entry.duration,
          width: entry.width,
          height: entry.height,
          reused: true,
        });
        continue;
      }

      const url = URL.createObjectURL(file);
      const probed = await probe(url, kind);
      if (!probed.readable) {
        URL.revokeObjectURL(url);
        skipped.push({
          name: file.name,
          reason: kind === 'video' ? 'the browser could not decode this video' : `the browser could not read this ${kind}`,
        });
        continue;
      }

      const id = uniqueId(slug(file.name));
      const record = { file, url, ...probed, poster: null };
      entries.set(id, record);
      items.push({
        id,
        kind,
        src: `local://${file.name}`,
        name: file.name,
        duration: probed.duration,
        width: probed.width,
        height: probed.height,
      });

      // Posters are a nicety: never hold the import up for one.
      posterForSource(url, kind).then((poster) => {
        if (!poster) return;
        const current = entries.get(id);
        if (!current || current.url !== url) return;
        current.poster = poster;
        posterListener?.(id, poster);
      }).catch(() => {});
    }

    return { items, skipped };
  }

  /** Re-attach a file to an existing media id after a project is reopened. */
  async function relink(mediaId, file) {
    const kind = kindOf(file);
    if (!kind) return { ok: false, message: `${file.name} is not a video, image or audio file` };
    const url = URL.createObjectURL(file);
    const probed = await probe(url, kind);
    if (!probed.readable) {
      URL.revokeObjectURL(url);
      return { ok: false, message: `${file.name} could not be decoded by this browser` };
    }
    const previous = entries.get(mediaId);
    if (previous) URL.revokeObjectURL(previous.url);
    entries.set(mediaId, { file, url, ...probed, poster: null });
    posterForSource(url, kind).then((poster) => {
      if (!poster) return;
      const current = entries.get(mediaId);
      if (!current || current.url !== url) return;
      current.poster = poster;
      posterListener?.(mediaId, poster);
    }).catch(() => {});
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

  function count() {
    return entries.size;
  }

  return {
    importFiles, relink, forget, dispose, srcFor, urlFor, posterFor, fileFor,
    has, missing, isLocal, onPoster, count,
  };
}
