/**
 * Export with MediaRecorder.
 *
 * The canvas stream and the audio master bus are recorded together in realtime,
 * so the output matches what the player shows and hears: same renderer, same
 * audio graph, no second code path to drift out of sync.
 */

const MIME_CANDIDATES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
  'video/mp4',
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

/**
 * @param {{canvas: HTMLCanvasElement, model: object, renderer: object, audio: object,
 *          onProgress?: (p: number) => void, onPhase?: (text: string) => void}} options
 * @returns {Promise<{blob: Blob, mimeType: string, extension: string, durationMs: number}>}
 */
export async function exportProject({ canvas, model, renderer, audio, onProgress, onPhase }) {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('This browser has no MediaRecorder, so it cannot record a video');
  }
  if (typeof canvas.captureStream !== 'function') {
    throw new Error('This browser cannot capture a canvas stream');
  }

  onPhase?.('Preparing audio…');
  await audio.ensure();
  await audio.prepare(model);

  const mimeType = pickMimeType();
  const stream = canvas.captureStream(model.fps);
  const audioStream = audio.stream;
  if (audioStream) for (const track of audioStream.getAudioTracks()) stream.addTrack(track);

  const recorder = new MediaRecorder(stream, {
    ...(mimeType ? { mimeType } : {}),
    videoBitsPerSecond: 12_000_000,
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
  renderer.renderAt(0, { playing: false });
  recorder.start(100);
  audio.play(model, 0);

  const started = performance.now();
  const duration = model.duration;

  await new Promise((resolve) => {
    const frame = (now) => {
      const t = Math.min(duration, now - started);
      renderer.renderAt(t, { playing: true });
      onProgress?.(t / duration);
      if (t < duration) requestAnimationFrame(frame);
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
