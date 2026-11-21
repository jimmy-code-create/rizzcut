/**
 * Export with MediaRecorder.
 *
 * The canvas stream and the audio master bus are recorded together in realtime,
 * so the output matches what the player shows and hears: same renderer, same
 * audio graph, no second code path to drift out of sync.
 *
 * Output goes through one extra canvas so the export can be scaled (1080p, 720p,
 * 480p) and recorded at a different frame rate from the sequence, without
 * touching the renderer or the monitor canvas.
 */

const MIME_CANDIDATES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
  'video/mp4',
];

export const QUALITY_PRESETS = [
  { id: 'high', label: 'High', bitrate: 16_000_000, note: 'Best for a master file' },
  { id: 'standard', label: 'Standard', bitrate: 10_000_000, note: 'Balanced' },
  { id: 'small', label: 'Small', bitrate: 5_000_000, note: 'Fast to upload' },
];

export function pickMimeType() {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const type of MIME_CANDIDATES) {
    if (MediaRecorder.isTypeSupported?.(type)) return type;
  }
  return '';
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function evenSize(value) {
  return Math.max(2, Math.round(value / 2) * 2);
}

/**
 * @param {{canvas: HTMLCanvasElement, model: object, renderer: object, audio: object,
 *          scale?: number, fps?: number, bitrate?: number,
 *          onProgress?: (p: number) => void, onPhase?: (text: string) => void}} options
 * @returns {Promise<{blob: Blob, mimeType: string, extension: string, durationMs: number}>}
 */
export async function exportProject({
  canvas,
  model,
  renderer,
  audio,
  scale = 1,
  fps = null,
  bitrate = 12_000_000,
  onProgress,
  onPhase,
}) {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('This browser has no MediaRecorder, so it cannot record a video');
  }
  if (typeof canvas.captureStream !== 'function') {
    throw new Error('This browser cannot capture a canvas stream');
  }

  onPhase?.('Preparing audio…');
  await audio.ensure();
  await audio.prepare(model);

  const frameRate = fps ?? model.fps;
  const outWidth = evenSize(model.width * scale);
  const outHeight = evenSize(model.height * scale);
  const output = document.createElement('canvas');
  output.width = outWidth;
  output.height = outHeight;
  const octx = output.getContext('2d', { alpha: false });

  const draw = (playing) => {
    renderer.renderAt(currentTime, { playing });
    octx.setTransform(1, 0, 0, 1, 0, 0);
    octx.globalAlpha = 1;
    octx.globalCompositeOperation = 'source-over';
    octx.fillStyle = model.background;
    octx.fillRect(0, 0, outWidth, outHeight);
    octx.drawImage(canvas, 0, 0, outWidth, outHeight);
  };

  let currentTime = 0;
  draw(false);

  const mimeType = pickMimeType();
  const stream = output.captureStream(frameRate);
  const audioStream = audio.stream;
  if (audioStream) for (const track of audioStream.getAudioTracks()) stream.addTrack(track);

  const recorder = new MediaRecorder(stream, {
    ...(mimeType ? { mimeType } : {}),
    videoBitsPerSecond: bitrate,
    audioBitsPerSecond: 160_000,
  });

  const chunks = [];
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) chunks.push(event.data);
  };
  const stopped = new Promise((resolve) => {
    recorder.onstop = resolve;
  });

  onPhase?.('Recording…');
  recorder.start(100);
  audio.play(model, 0);

  const started = performance.now();
  const duration = model.duration;

  await new Promise((resolve) => {
    const frame = (now) => {
      currentTime = Math.min(duration, now - started);
      draw(true);
      onProgress?.(currentTime / duration);
      if (currentTime < duration) requestAnimationFrame(frame);
      else resolve();
    };
    requestAnimationFrame(frame);
  });

  // Let the final frame and the tail of the audio reach the recorder.
  await new Promise((resolve) => setTimeout(resolve, 180));
  recorder.stop();
  await stopped;
  audio.stop();

  for (const track of stream.getTracks()) {
    if (track.kind === 'video') track.stop();
  }

  const type = recorder.mimeType || mimeType || 'video/webm';
  const blob = new Blob(chunks, { type });
  return {
    blob,
    mimeType: type,
    extension: type.includes('mp4') ? 'mp4' : 'webm',
    durationMs: duration,
  };
}
