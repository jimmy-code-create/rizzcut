/**
 * The timeline dock: a ruler, one row per track, clips you can select, move and
 * trim, a playhead that follows the transport, and a zoom level in pixels per
 * second. Dragging is visual until the pointer is released, then the document
 * takes the change and rebuilds this view.
 */

import { icon } from './icons.js';

const MIN_CLIP = 100;
const TICK_STEPS = [250, 500, 1000, 2000, 5000, 10000, 15000, 30000, 60000];
const TRACK_TAG = { text: 'T', video: 'V', image: 'I', audio: 'A' };
const ROW_H = 34;

/** Audio clips may overlap, so pack them into stacked sub-lanes. */
function packLanes(track) {
  const lanes = new Map();
  if (track.type !== 'audio') {
    for (const clip of track.clips) lanes.set(clip.id, 0);
    return lanes;
  }
  const ends = [];
  for (const clip of [...track.clips].sort((a, b) => a.start - b.start || a.end - b.end)) {
    let index = ends.findIndex((end) => end <= clip.start + 1);
    if (index === -1) {
      index = ends.length;
      ends.push(clip.end);
    } else {
      ends[index] = clip.end;
    }
    lanes.set(clip.id, index);
  }
  return lanes;
}

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

/** Track types are strict: text, video/image and audio never mix. */
function trackAccepts(track, clip) {
  if (!track || track.locked) return false;
  if (track.type === 'audio') return clip.type === 'audio';
  if (track.type === 'text') return clip.type === 'text';
  return clip.type === 'video' || clip.type === 'image';
}

/** First gap at or after `desired` that fits the whole clip, or null. */
function firstFreeStart(clips, desired, wanted, projectDuration) {
  const sorted = [...clips].sort((a, b) => a.start - b.start);
  let start = Math.max(0, Math.round(desired));
  for (let guard = 0; guard < 60; guard += 1) {
    const hit = sorted.find((item) => start < item.start + item.duration && start + wanted > item.start);
    if (!hit) break;
    start = hit.start + hit.duration;
  }
  return start + wanted > projectDuration ? null : start;
}

const formatTick = (ms) => {
  const total = Math.max(0, Math.round(ms));
  return `${Math.floor(total / 60000)}:${String(Math.floor((total % 60000) / 1000)).padStart(2, '0')}`;
};

const formatClock = (ms) => {
  const total = Math.max(0, Math.round(ms));
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const millis = total % 1000;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
};

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

function clipLabel(clip, model) {
  if (clip.type === 'text') return String(clip.text).split('\n')[0] || 'Text';
  if (clip.type === 'audio') return clip.sound?.asset?.name ?? clip.sound?.id ?? 'Sound';
  if (clip.type === 'video' || clip.type === 'image') {
    return model?.mediaById?.get(clip.media)?.name ?? clip.media ?? clip.id;
  }
  return clip.id;
}

export function createTimelineView({
  root,
  model,
  selectionId = null,
  time = 0,
  pxPerSecond = 90,
  snap = true,
  scrollLeft = 0,
  onSeek,
  onSelect,
  onClipChange,
  onClipMove,
  onZoom,
  onMute,
  onFlag,
}) {
  root.replaceChildren();

  const duration = model.duration;
  // The gutter width lives in CSS (112 px on phones, 172 on desktop); reading it
  // back keeps the ruler, clip maths and sticky labels on the same pixel grid.
  const cssLabel = parseFloat(getComputedStyle(root).getPropertyValue('--tl-label'));
  const LABEL_W = Number.isFinite(cssLabel) && cssLabel > 0
    ? cssLabel
    : (window.innerWidth <= 720 ? 112 : 172);
  const pxPerMs = pxPerSecond / 1000;
  const contentWidth = Math.max(240, (duration / 1000) * pxPerSecond);
  const playheadMs = clamp(time, 0, duration);
  const cleanup = [];

  const scroll = el('div', 'tl__scroll');
  const inner = el('div', 'tl__inner');
  inner.style.width = `${LABEL_W + contentWidth}px`;

  /* -------------------------------------------------------------------- ruler */

  const rulerRow = el('div', 'tl__rulerRow');
  const corner = el('div', 'tl__corner');
  corner.append(el('span', 'tl__corner-title', 'Tracks'), el('span', 'tl__corner-meta', String(model.tracks.length)));

  const ruler = el('div', 'tl__ruler');
  ruler.style.width = `${contentWidth}px`;

  const step = TICK_STEPS.find((candidate) => (candidate / 1000) * pxPerSecond >= 56) ?? 60000;
  for (let t = 0; t <= duration; t += step) {
    const x = t * pxPerMs;
    const tick = el('span', 'tl__tick', formatTick(t));
    tick.style.left = `${x}px`;
    ruler.append(tick);

    for (let k = 1; k < 5; k += 1) {
      const minor = t + (step * k) / 5;
      if (minor > duration) break;
      const line = el('span', 'tl__tick-minor');
      line.style.left = `${minor * pxPerMs}px`;
      ruler.append(line);
    }
  }

  rulerRow.append(corner, ruler);

  function timeFromEvent(event, trackEl) {
    const rect = trackEl.getBoundingClientRect();
    return clamp(((event.clientX - rect.left) / rect.width) * duration, 0, duration);
  }

  // Scrubbing works with a mouse and with a finger: the ruler owns the pointer
  // for the whole gesture, so a fast drag that slips off the ruler keeps going.
  function startScrub(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (event.cancelable) event.preventDefault();
    const pointerId = event.pointerId;
    ruler.setPointerCapture?.(pointerId);
    onSeek(timeFromEvent(event, ruler));

    const move = (moveEvent) => {
      if (pinch) return;
      if (!(moveEvent.buttons & 1) && moveEvent.pointerType === 'mouse') return;
      onSeek(timeFromEvent(moveEvent, ruler));
    };
    const stop = () => {
      scrubStop = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
    scrubStop = stop;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  }

  ruler.addEventListener('pointerdown', startScrub);

  /* --------------------------------------------------------------------- rows */

  const visualTracks = model.tracks.filter((track) => track.type !== 'audio').reverse();
  const audioTracks = model.tracks.filter((track) => track.type === 'audio');
  const ordered = [...visualTracks, ...audioTracks];

  let playheadTime = playheadMs;
  let drag = null;
  let scrubStop = null;

  // Drag contract: a tap selects, a swipe scrolls the timeline, and only a
  // deliberate gesture turns into a clip move — 3 px with a mouse or a short hold
  // with a finger. Trim handles are explicit targets, so they start at once.
  const MOVE_THRESHOLD = 3;
  const HOLD_MS = 220;
  const EDGE_SCROLL = 56;

  function blockTouchScroll(event) {
    if (event.cancelable) event.preventDefault();
  }

  function contentXOf(event) {
    const rect = scroll.getBoundingClientRect();
    return event.clientX - rect.left + scroll.scrollLeft;
  }

  function snapMs(value, extra = []) {
    if (!snap) return Math.round(value);
    const threshold = (7 / pxPerSecond) * 1000;
    let best = Math.round(value / 50) * 50;
    let bestDistance = threshold;
    for (const candidate of [0, duration, playheadTime, ...extra]) {
      if (!Number.isFinite(candidate)) continue;
      const distance = Math.abs(candidate - value);
      if (distance < bestDistance) {
        best = candidate;
        bestDistance = distance;
      }
    }
    return Math.round(best);
  }

  function ensureTip() {
    let tip = inner.querySelector('.tl__drag-tip');
    if (!tip) {
      tip = el('div', 'tl__drag-tip');
      inner.append(tip);
    }
    return tip;
  }

  function ensureSnapLine() {
    let line = inner.querySelector('.tl__snap');
    if (!line) {
      line = el('div', 'tl__snap');
      inner.append(line);
    }
    return line;
  }

  function beginDrag(event, clip, track, lane, clipEl, mode) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.stopPropagation();
    // A finger is not committed yet: it may become a pan or half of a pinch.
    // Touch selection happens on the tap click or when a hold lifts the clip.
    const selectOnPress = event.pointerType === 'mouse';
    if (selectOnPress) onSelect(clip.id);

    const clips = [...track.clips].sort((a, b) => a.start - b.start);
    const index = clips.findIndex((item) => item.id === clip.id);
    const previous = index > 0 ? clips[index - 1] : null;
    const next = index >= 0 ? clips[index + 1] : null;
    const ownAllowance = clip.transition?.duration ?? 0;
    const nextAllowance = next?.transition?.duration ?? 0;
    const clipDuration = clip.duration;

    // Drop targets are the rows themselves. Their rectangles are read once: a
    // clip drag only scrolls sideways, so the vertical bounds stay valid.
    const rows = [...inner.querySelectorAll('.tl__row')]
      .map((rowEl) => ({
        rowEl,
        laneEl: rowEl.querySelector('.tl__lane'),
        track: model.tracks.find((item) => item.id === rowEl.dataset.track) ?? null,
        rect: rowEl.getBoundingClientRect(),
      }))
      .filter((row) => row.track && row.laneEl);

    const original = {
      min: track.type === 'audio' ? 0 : Math.max(0, (previous?.end ?? 0) - ownAllowance),
      max: track.type === 'audio'
        ? duration - clipDuration
        : (next ? next.start + nextAllowance : duration) - clipDuration,
      maxEnd: track.type === 'audio'
        ? duration
        : (next ? next.start + nextAllowance : duration),
      candidates: [
        previous?.end,
        next?.start,
        ...track.clips.filter((item) => item.id !== clip.id).flatMap((item) => [item.start, item.end]),
      ].filter(Number.isFinite),
    };
    if (original.max < original.min) original.max = original.min;

    const state = {
      clip,
      track,
      clipEl,
      mode,
      rows,
      selectOnPress,
      canRetrack: mode === 'move',
      originStart: clip.start,
      originEnd: clip.end,
      originDuration: clipDuration,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startContentX: contentXOf(event),
      lastClientX: event.clientX,
      lastClientY: event.clientY,
      pointerId: event.pointerId,
      isTouch: event.pointerType !== 'mouse',
      activated: false,
      next: null,
      target: null,
      dropStart: clip.start,
      dropBlocked: false,
      ghost: null,
      limits: original,
    };
    drag = state;

    const draw = (value, edge) => {
      const start = state.target && !state.dropBlocked ? state.dropStart : (state.next?.start ?? state.originStart);
      const span = state.next?.duration ?? state.originDuration;
      const target = state.target;

      const tip = ensureTip();
      tip.hidden = false;
      tip.classList.toggle('is-blocked', state.dropBlocked);
      const where = target && target.track.id !== track.id ? `${target.track.name} · ` : '';
      tip.textContent = state.dropBlocked
        ? `Can’t drop on ${target?.track.name ?? 'this track'}`
        : `${where}${formatClock(start)} → ${formatClock(start + span)}`;
      tip.style.transform = `translateX(${LABEL_W + start * pxPerMs}px)`;

      const line = ensureSnapLine();
      // The guide only appears when a real edge (clip, playhead, 0 or end) pulled
      // the value, not when it merely rounded to the 50 ms grid.
      const pulled = snap && Math.abs(value - edge) > 0.01;
      line.hidden = !pulled;
      if (pulled) line.style.transform = `translateX(${LABEL_W + edge * pxPerMs}px)`;

      if (state.ghost) {
        const ghostStart = state.target && !state.dropBlocked ? state.dropStart : start;
        state.ghost.style.left = `${ghostStart * pxPerMs}px`;
        state.ghost.style.width = `${Math.max(2, span * pxPerMs)}px`;
        state.ghost.classList.toggle('is-blocked', state.dropBlocked);
      }
    };

    function limitsFor(targetTrack) {
      if (targetTrack.id === track.id) return original;
      const candidates = [
        0,
        duration,
        playheadTime,
        ...targetTrack.clips.flatMap((item) => [item.start, item.end]),
      ].filter(Number.isFinite);
      return {
        min: 0,
        max: Math.max(0, duration - clipDuration),
        maxEnd: duration,
        candidates,
      };
    }

    function setTarget(row, blocked) {
      if (state.target === row && state.dropBlocked === Boolean(blocked)) return;
      state.target?.rowEl.classList.remove('is-drop-target', 'is-drop-blocked');
      state.ghost?.remove();
      state.ghost = null;
      state.target = row;
      state.dropBlocked = Boolean(blocked);
      if (row) {
        row.rowEl.classList.add(blocked ? 'is-drop-blocked' : 'is-drop-target');
        if (!blocked) {
          state.ghost = el('div', 'tl__drop-ghost');
          row.laneEl.append(state.ghost);
        }
      }
      state.limits = row && !blocked && row.track ? limitsFor(row.track) : original;
      if (state.activated) apply();
    }

    const clearTarget = () => setTarget(null, false);

    function updateTargetFromPointer() {
      if (!state.canRetrack || !state.activated) return;
      const dy = state.lastClientY - state.startClientY;
      if (Math.abs(dy) < 16) {
        clearTarget();
        return;
      }
      const row = rows.find((item) => state.lastClientY >= item.rect.top && state.lastClientY <= item.rect.bottom);
      if (!row || row.track.id === track.id) {
        clearTarget();
        return;
      }
      setTarget(row, !trackAccepts(row.track, clip) || row.track.locked);
    }

    const apply = () => {
      if (drag !== state || !state.activated) return;
      const delta = ((contentXOf({ clientX: state.lastClientX }) - state.startContentX) / pxPerSecond) * 1000;
      const limits = state.limits ?? original;
      let start = state.originStart;
      let end = state.originEnd;
      let edge = 0;
      let rawValue = 0;

      if (state.mode === 'move') {
        rawValue = clamp(state.originStart + delta, limits.min, limits.max);
        start = clamp(snapMs(rawValue, limits.candidates), limits.min, limits.max);
        end = start + state.originDuration;
        edge = start;
      } else if (state.mode === 'trim-start') {
        rawValue = clamp(state.originStart + delta, original.min, state.originEnd - MIN_CLIP);
        start = clamp(snapMs(rawValue, original.candidates), original.min, state.originEnd - MIN_CLIP);
        edge = start;
      } else {
        rawValue = clamp(state.originEnd + delta, state.originStart + MIN_CLIP, original.maxEnd);
        end = clamp(snapMs(rawValue, original.candidates), state.originStart + MIN_CLIP, original.maxEnd);
        edge = end;
      }

      start = Math.round(start);
      end = Math.round(end);
      state.next = { start, duration: end - start };

      if (state.target && !state.dropBlocked) {
        const wanted = end - start;
        const targetTrack = state.target.track;
        const resolved = targetTrack.type === 'audio'
          ? clamp(start, 0, Math.max(0, duration - wanted))
          : firstFreeStart(targetTrack.clips, start, wanted, duration);
        state.dropStart = resolved ?? start;
        if (resolved === null) {
          state.dropBlocked = true;
          state.target.rowEl.classList.remove('is-drop-target');
          state.target.rowEl.classList.add('is-drop-blocked');
        }
      } else {
        state.dropStart = start;
      }

      clipEl.style.left = `${start * pxPerMs}px`;
      clipEl.style.width = `${Math.max(2, (end - start) * pxPerMs)}px`;
      draw(rawValue, edge);
    };

    let rafId = 0;
    const edgeScroll = () => {
      rafId = 0;
      if (drag !== state || !state.activated) return;
      const rect = scroll.getBoundingClientRect();
      const x = state.lastClientX;
      let step = 0;
      if (x < rect.left + EDGE_SCROLL) step = -Math.min(1, (rect.left + EDGE_SCROLL - x) / EDGE_SCROLL);
      else if (x > rect.right - EDGE_SCROLL) step = Math.min(1, (x - (rect.right - EDGE_SCROLL)) / EDGE_SCROLL);
      if (step) {
        const max = Math.max(0, scroll.scrollWidth - scroll.clientWidth);
        const before = scroll.scrollLeft;
        scroll.scrollLeft = clamp(before + step * 14, 0, max);
        if (scroll.scrollLeft !== before) apply();
      }
      rafId = requestAnimationFrame(edgeScroll);
    };

    const activate = () => {
      if (drag !== state || state.activated) return;
      state.activated = true;
      // Ignore the pixels spent proving this is a drag, so the clip does not jump.
      state.startContentX = contentXOf({ clientX: state.lastClientX });
      state.startClientY = state.lastClientY;
      clipEl.classList.add('is-lifted');
      document.body.classList.add('is-dragging');
      if (!state.selectOnPress) onSelect(state.clip.id);
      if (state.canRetrack) document.body.classList.add('is-retracking');
      if (state.isTouch) {
        document.addEventListener('touchmove', blockTouchScroll, { passive: false });
        navigator.vibrate?.(8);
      }
      rafId = requestAnimationFrame(edgeScroll);
    };

    let holdTimer = 0;

    const resetVisual = () => {
      clipEl.style.transform = '';
      clipEl.style.left = `${state.originStart * pxPerMs}px`;
      clipEl.style.width = `${Math.max(2, state.originDuration * pxPerMs)}px`;
      clipEl.classList.remove('is-lifted');
      state.target?.rowEl.classList.remove('is-drop-target', 'is-drop-blocked');
      state.ghost?.remove();
      state.ghost = null;
      document.body.classList.remove('is-retracking');
      inner.querySelector('.tl__drag-tip')?.remove();
      const line = inner.querySelector('.tl__snap');
      if (line) line.hidden = true;
    };

    const finish = (commit) => {
      clearTimeout(holdTimer);
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      document.removeEventListener('touchmove', blockTouchScroll, { passive: false });
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      if (drag === state) drag = null;
      state.target?.rowEl.classList.remove('is-drop-target', 'is-drop-blocked');
      state.ghost?.remove();
      state.ghost = null;
      clipEl.classList.remove('is-lifted');
      clipEl.style.transform = '';
      document.body.classList.remove('is-dragging', 'is-retracking');
      inner.querySelector('.tl__drag-tip')?.remove();
      const line = inner.querySelector('.tl__snap');
      if (line) line.hidden = true;

      if (!commit || !state.next) {
        resetVisual();
        return;
      }

      // Dropped on another compatible row: hand the whole move to the document
      // in one step, so undo sees a single history entry.
      if (state.target && !state.dropBlocked && state.target.track.id !== track.id) {
        onClipMove?.(state.clip.id, state.target.track.id, { start: state.dropStart });
        return;
      }
      if (state.target && state.dropBlocked) {
        resetVisual();
        return;
      }

      const patch = state.mode === 'move'
        ? { start: state.next.start }
        : { start: state.next.start, duration: state.next.duration };
      if (patch.start === state.originStart && (!patch.duration || patch.duration === state.clip.duration)) {
        resetVisual();
        return;
      }
      onClipChange(state.clip.id, patch);
    };

    const move = (moveEvent) => {
      if (drag !== state) return;
      if (state.pointerId !== undefined && moveEvent.pointerId !== undefined && moveEvent.pointerId !== state.pointerId) return;
      state.lastClientX = moveEvent.clientX;
      state.lastClientY = moveEvent.clientY;
      if (!state.activated) {
        // A finger that swipes pans the timeline instead of nudging the clip.
        if (state.isTouch) return;
        const dx = moveEvent.clientX - state.startClientX;
        const dy = moveEvent.clientY - state.startClientY;
        if (Math.hypot(dx, dy) < MOVE_THRESHOLD) return;
        activate();
        if (!state.activated) return;
      }
      if (moveEvent.cancelable) moveEvent.preventDefault();

      if (state.canRetrack) {
        const dy = moveEvent.clientY - state.startClientY;
        clipEl.style.transform = Math.abs(dy) > 8 ? `translateY(${dy}px) scale(1.04)` : '';
        updateTargetFromPointer();
      }
      apply();
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    state.cancel = cancel;

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    clipEl.addEventListener('contextmenu', (event) => {
      if (state.activated) event.preventDefault();
    }, { once: true });

    if (state.isTouch && state.mode !== 'move') activate();
    if (state.isTouch && state.mode === 'move') holdTimer = setTimeout(activate, HOLD_MS);
  }

  function makeClip(clip, track, lane, laneIndex = 0) {
    const label = clipLabel(clip, model);
    const clipEl = el('div', 'tl__clip');
    clipEl.dataset.clipId = clip.id;
    clipEl.dataset.type = clip.type;
    clipEl.style.left = `${clip.start * pxPerMs}px`;
    clipEl.style.width = `${Math.max(2, clip.duration * pxPerMs)}px`;
    clipEl.style.top = `${3 + laneIndex * ROW_H}px`;
    clipEl.style.height = `${ROW_H - 6}px`;
    clipEl.tabIndex = 0;
    clipEl.setAttribute('role', 'button');
    clipEl.setAttribute('aria-pressed', String(selectionId === clip.id));
    clipEl.title = `${label}\n${formatClock(clip.start)} → ${formatClock(clip.end)}`;
    if (selectionId === clip.id) clipEl.classList.add('is-selected');
    if (clip.transition) clipEl.classList.add('has-transition');
    if (clip.type === 'audio') clipEl.classList.add('is-audio');

    const head = el('span', 'tl__clip-head');
    head.append(el('span', 'tl__clip-tag', TRACK_TAG[clip.type] ?? 'C'));
    head.append(el('span', 'tl__clip-name', label));
    clipEl.append(head);

    if (clip.type === 'audio') clipEl.append(el('span', 'tl__clip-wave'));
    if (clip.type === 'video' || clip.type === 'image') clipEl.append(el('span', 'tl__clip-film'));

    const badges = [];
    if (clip.freeze) badges.push('frozen');
    else if (clip.reverse) badges.push('reverse');
    else if ((clip.speed ?? 1) !== 1) badges.push(`${clip.speed}×`);
    if (clip.keyframes?.speed) badges.push('ramp');
    if (clip.key) badges.push('key');
    if (clip.mask) badges.push('mask');
    if (clip.grade) badges.push('grade');
    if (clip.blend && clip.blend !== 'normal') badges.push(clip.blend);
    if (badges.length) {
      const fx = el('span', 'tl__clip-fx', badges.join(' · '));
      fx.title = badges.join(' · ');
      head.append(fx);
    }

    if (clip.transition) {
      const trans = el('span', 'tl__clip-trans');
      trans.style.width = `${(clip.transition.duration / clip.duration) * 100}%`;
      trans.title = `${clip.transition.asset?.name ?? clip.transition.id} · ${clip.transition.duration} ms`;
      clipEl.append(trans);
    }

    if (clip.keyframes) {
      const times = new Set();
      for (const list of Object.values(clip.keyframes)) {
        for (const keyframe of list) times.add(keyframe.t);
      }
      for (const t of times) {
        const diamond = el('span', 'tl__kf');
        diamond.style.left = `${Math.min(100, (t / clip.duration) * 100)}%`;
        diamond.title = `Keyframe at ${(t / 1000).toFixed(2)}s`;
        clipEl.append(diamond);
      }
    }

    if (track.locked) {
      clipEl.classList.add('is-locked');
      clipEl.title = `${track.name ?? track.id} is locked`;
    } else {
      const left = el('span', 'tl__handle tl__handle--left');
      left.title = 'Trim in';
      left.addEventListener('pointerdown', (event) => beginDrag(event, clip, track, lane, clipEl, 'trim-start'));
      const right = el('span', 'tl__handle tl__handle--right');
      right.title = 'Trim out';
      right.addEventListener('pointerdown', (event) => beginDrag(event, clip, track, lane, clipEl, 'trim-end'));
      clipEl.append(left, right);

      clipEl.addEventListener('pointerdown', (event) => {
        if (event.target === left || event.target === right) return;
        beginDrag(event, clip, track, lane, clipEl, 'move');
      });
    }
    clipEl.addEventListener('click', (event) => {
      event.stopPropagation();
      onSelect(clip.id);
    });
    clipEl.addEventListener('dblclick', (event) => {
      event.stopPropagation();
      onSeek(clip.start);
    });
    clipEl.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        event.stopPropagation();
        onSelect(clip.id);
        onSeek(clip.start);
      }
    });

    return clipEl;
  }

  function makeRow(track) {
    const lanes = packLanes(track);
    const laneCount = Math.max(1, ...[...lanes.values()].map((index) => index + 1));

    const row = el('div', 'tl__row');
    row.dataset.type = track.type;
    row.dataset.track = track.id;
    row.style.height = `${laneCount * ROW_H}px`;
    if (selectionId && track.clips.some((clip) => clip.id === selectionId)) row.classList.add('is-active');

    const label = el('div', 'tl__label');
    const swatch = el('span', 'tl__swatch');
    swatch.dataset.type = track.type;
    const name = el('span', 'tl__name', track.name);
    name.title = track.name;
    const count = el('span', 'tl__count', String(track.clips.length));
    label.append(swatch, name, count);

    const flags = el('span', 'tl__flags');
    const flag = (key, iconName, onLabel, offLabel, on) => {
      const button = el('button', 'tl__flag');
      button.type = 'button';
      button.innerHTML = icon(iconName, 12);
      const action = on ? offLabel : onLabel;
      button.title = `${action} ${track.name ?? track.id}`;
      button.setAttribute('aria-label', `${action} ${track.name ?? track.id}`);
      button.setAttribute('aria-pressed', String(on));
      if (on) button.classList.add('is-on');
      button.addEventListener('pointerdown', (event) => event.stopPropagation());
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        onFlag?.(track.id, key, !on);
      });
      flags.append(button);
    };
    if (track.type === 'audio') {
      const mute = el('button', 'tl__flag');
      mute.type = 'button';
      mute.innerHTML = icon('mute', 12);
      mute.title = track.muted ? 'Unmute track' : 'Mute track';
      mute.setAttribute('aria-label', track.muted ? 'Unmute track' : 'Mute track');
      mute.setAttribute('aria-pressed', String(Boolean(track.muted)));
      if (track.muted) mute.classList.add('is-on');
      mute.addEventListener('pointerdown', (event) => event.stopPropagation());
      mute.addEventListener('click', (event) => {
        event.stopPropagation();
        onMute?.(track.id);
      });
      flags.append(mute);
    } else {
      flag('hidden', track.hidden ? 'eyeOff' : 'eye', 'Hide', 'Show', Boolean(track.hidden));
    }
    flag('solo', 'solo', 'Solo', 'Unsolo', Boolean(track.solo));
    flag('locked', track.locked ? 'lock' : 'unlock', 'Lock', 'Unlock', Boolean(track.locked));
    label.append(flags);

    const lane = el('div', 'tl__lane');
    lane.dataset.track = track.id;
    lane.style.width = `${contentWidth}px`;

    if (!track.clips.length) {
      const empty = el('span', 'tl__empty', 'Empty track');
      lane.append(empty);
    }

    for (const clip of track.clips) lane.append(makeClip(clip, track, lane, lanes.get(clip.id) ?? 0));

    lane.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      if (event.target.closest('.tl__clip')) return;
      onSelect(null);
      onSeek(timeFromEvent(event, lane));
      const move = (moveEvent) => {
        if (pinch || event.buttons !== 1) return;
        onSeek(timeFromEvent(moveEvent, lane));
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    });

    row.append(label, lane);
    return row;
  }

  for (const track of ordered) inner.append(makeRow(track));

  const playhead = el('div', 'tl__playhead');
  inner.append(playhead);

  scroll.append(rulerRow, inner);
  root.append(scroll);
  scroll.scrollLeft = scrollLeft;

  /* -------------------------------------------------------------- pinch zoom */

  let pinch = null;
  let zoomBadge = null;

  const touchDistance = (touches) => Math.hypot(
    touches[0].clientX - touches[1].clientX,
    touches[0].clientY - touches[1].clientY,
  ) || 1;

  function badgeNode() {
    if (!zoomBadge) {
      zoomBadge = el('div', 'tl__zoom-badge');
      zoomBadge.hidden = true;
      root.append(zoomBadge);
    }
    return zoomBadge;
  }

  function showZoom(value) {
    const badge = badgeNode();
    badge.hidden = false;
    badge.textContent = `${value} px/s`;
  }

  // Live preview: every lane and the ruler scale around the time between the
  // fingers. The document is only rebuilt once, when the gesture ends.
  function paintPinch(scale) {
    for (const laneEl of inner.querySelectorAll('.tl__lane')) {
      laneEl.style.transformOrigin = `${pinch.anchorX}px 0px`;
      laneEl.style.transform = `scaleX(${scale})`;
    }
    ruler.style.transformOrigin = `${pinch.anchorX}px 0px`;
    ruler.style.transform = `scaleX(${scale})`;
  }

  function startPinch(event) {
    if (event.touches.length !== 2) return;
    drag?.cancel?.();
    scrubStop?.();
    const rect = scroll.getBoundingClientRect();
    const midX = (event.touches[0].clientX + event.touches[1].clientX) / 2;
    const contentX = midX - rect.left + scroll.scrollLeft;
    pinch = {
      startPx: pxPerSecond,
      startDistance: touchDistance(event.touches),
      anchorX: Math.max(0, contentX - LABEL_W),
      focalMs: clamp((contentX - LABEL_W) / pxPerMs, 0, duration),
      focalClientX: midX,
      next: pxPerSecond,
    };
    root.classList.add('is-pinching');
    document.body.classList.add('is-tl-pinching');
    showZoom(pxPerSecond);
  }

  function movePinch(event) {
    if (!pinch || event.touches.length < 2) return;
    if (event.cancelable) event.preventDefault();
    const ratio = touchDistance(event.touches) / pinch.startDistance;
    const next = clamp(Math.round((pinch.startPx * ratio) / 10) * 10, 20, 320);
    pinch.next = next;
    paintPinch(next / pinch.startPx);
    showZoom(next);
  }

  // Rebuild at the new scale, then put the focal time back under the finger
  // (or pointer). main renders synchronously, so the new scroll node exists.
  function commitZoom(next, focalMs, focalClientX) {
    onZoom?.(next);
    const nextScroll = root.querySelector('.tl__scroll');
    if (!nextScroll) return;
    const rect = nextScroll.getBoundingClientRect();
    const anchorX = focalClientX - rect.left;
    const max = Math.max(0, nextScroll.scrollWidth - nextScroll.clientWidth);
    nextScroll.scrollLeft = clamp(LABEL_W + focalMs * (next / 1000) - anchorX, 0, max);
  }

  function endPinch(commit) {
    if (!pinch) return;
    const { next, startPx, focalMs, focalClientX } = pinch;
    pinch = null;
    root.classList.remove('is-pinching');
    document.body.classList.remove('is-tl-pinching');
    for (const laneEl of inner.querySelectorAll('.tl__lane')) {
      laneEl.style.transform = '';
      laneEl.style.transformOrigin = '';
    }
    ruler.style.transform = '';
    ruler.style.transformOrigin = '';
    if (zoomBadge) zoomBadge.hidden = true;
    if (!commit || next === startPx) return;
    commitZoom(next, focalMs, focalClientX);
  }

  scroll.addEventListener('touchstart', (event) => {
    if (event.touches.length === 2) startPinch(event);
  }, { passive: true });
  scroll.addEventListener('touchmove', movePinch, { passive: false });
  scroll.addEventListener('touchend', (event) => {
    if (pinch && event.touches.length < 2) endPinch(true);
  }, { passive: true });
  scroll.addEventListener('touchcancel', () => endPinch(false), { passive: true });

  // A laptop trackpad pinch arrives as ctrl+wheel; treat it like two fingers.
  scroll.addEventListener('wheel', (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const rect = scroll.getBoundingClientRect();
    const contentX = event.clientX - rect.left + scroll.scrollLeft;
    const focalMs = clamp((contentX - LABEL_W) / pxPerMs, 0, duration);
    const factor = event.deltaY < 0 ? 1.12 : 0.9;
    const next = clamp(Math.round((pxPerSecond * factor) / 10) * 10, 20, 320);
    if (next === pxPerSecond) return;
    commitZoom(next, focalMs, event.clientX);
  }, { passive: false });

  function setTime(ms) {
    playheadTime = clamp(ms, 0, duration);
    playhead.style.transform = `translateX(${LABEL_W + playheadTime * pxPerMs}px)`;

    const x = playheadTime * pxPerMs;
    if (x < scroll.scrollLeft + 12) {
      scroll.scrollLeft = Math.max(0, x - 12);
    } else if (x > scroll.scrollLeft + scroll.clientWidth - LABEL_W - 28) {
      scroll.scrollLeft = Math.max(0, x - scroll.clientWidth + LABEL_W + 28);
    }
  }

  setTime(playheadMs);

  function setSelection(clipId) {
    for (const node of inner.querySelectorAll('.tl__clip')) {
      const active = node.dataset.clipId === clipId;
      node.classList.toggle('is-selected', active);
      node.setAttribute('aria-pressed', String(active));
    }
  }

  return {
    setTime,
    setSelection,
    dispose() {
      drag?.cancel?.();
      endPinch(false);
      for (const off of cleanup) off();
      cleanup.length = 0;
      root.replaceChildren();
    },
  };
}
