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
  onMute,
  onFlag,
}) {
  root.replaceChildren();

  const duration = model.duration;
  // Phones need more room for the clips and less for the track labels.
  const LABEL_W = window.innerWidth <= 720 ? 112 : 140;
  root.style.setProperty('--tl-label', `${LABEL_W}px`);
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

  let seekDrag = false;

  function timeFromEvent(event, trackEl) {
    const rect = trackEl.getBoundingClientRect();
    return clamp(((event.clientX - rect.left) / rect.width) * duration, 0, duration);
  }

  function startScrub(event) {
    if (event.button !== 0) return;
    seekDrag = true;
    onSeek(timeFromEvent(event, ruler));
    const move = (moveEvent) => {
      if (seekDrag) onSeek(timeFromEvent(moveEvent, ruler));
    };
    const up = () => {
      seekDrag = false;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  ruler.addEventListener('pointerdown', startScrub);

  /* --------------------------------------------------------------------- rows */

  const visualTracks = model.tracks.filter((track) => track.type !== 'audio').reverse();
  const audioTracks = model.tracks.filter((track) => track.type === 'audio');
  const ordered = [...visualTracks, ...audioTracks];

  let playheadTime = playheadMs;
  let drag = null;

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

  function beginDrag(event, clip, track, lane, clipEl, mode) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    onSelect(clip.id);

    const clips = [...track.clips].sort((a, b) => a.start - b.start);
    const index = clips.findIndex((item) => item.id === clip.id);
    const previous = index > 0 ? clips[index - 1] : null;
    const next = index >= 0 ? clips[index + 1] : null;
    const ownAllowance = clip.transition?.duration ?? 0;
    const nextAllowance = next?.transition?.duration ?? 0;

    drag = {
      clip,
      track,
      clipEl,
      mode,
      originStart: clip.start,
      originEnd: clip.end,
      startX: event.clientX,
      minStart: track.type === 'audio' ? 0 : Math.max(0, (previous?.end ?? 0) - ownAllowance),
      maxStart: track.type === 'audio'
        ? duration - clip.duration
        : (next ? next.start + nextAllowance : duration) - clip.duration,
      maxEnd: track.type === 'audio'
        ? duration
        : (next ? next.start + nextAllowance : duration),
      candidates: [
        previous?.end,
        next?.start,
        ...track.clips.filter((item) => item.id !== clip.id).flatMap((item) => [item.start, item.end]),
      ].filter(Number.isFinite),
    };
    if (drag.maxStart < drag.minStart) drag.maxStart = drag.minStart;

    const move = (moveEvent) => {
      if (!drag) return;
      const delta = ((moveEvent.clientX - drag.startX) / pxPerSecond) * 1000;
      let start = drag.originStart;
      let end = drag.originEnd;

      if (drag.mode === 'move') {
        start = clamp(drag.originStart + delta, drag.minStart, drag.maxStart);
        start = clamp(snapMs(start, drag.candidates), drag.minStart, drag.maxStart);
        end = start + (drag.originEnd - drag.originStart);
      } else if (drag.mode === 'trim-start') {
        start = clamp(drag.originStart + delta, drag.minStart, drag.originEnd - MIN_CLIP);
        start = clamp(snapMs(start, drag.candidates), drag.minStart, drag.originEnd - MIN_CLIP);
      } else {
        end = clamp(drag.originEnd + delta, drag.originStart + MIN_CLIP, drag.maxEnd);
        end = clamp(snapMs(end, drag.candidates), drag.originStart + MIN_CLIP, drag.maxEnd);
      }

      start = Math.round(start);
      end = Math.round(end);
      drag.next = { start, duration: end - start };
      clipEl.style.left = `${start * pxPerMs}px`;
      clipEl.style.width = `${Math.max(2, (end - start) * pxPerMs)}px`;

      const tip = ensureTip();
      tip.hidden = false;
      tip.textContent = `${formatClock(start)} → ${formatClock(end)}`;
      tip.style.transform = `translateX(${LABEL_W + start * pxPerMs}px)`;
    };

    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      document.body.classList.remove('is-dragging');
      const finished = drag;
      drag = null;
      const tip = inner.querySelector('.tl__drag-tip');
      if (tip) tip.remove();
      if (!finished?.next) return;
      const patch = finished.mode === 'move'
        ? { start: finished.next.start }
        : { start: finished.next.start, duration: finished.next.duration };
      if (patch.start === finished.originStart && (!patch.duration || patch.duration === finished.clip.duration)) {
        return;
      }
      onClipChange(finished.clip.id, patch);
    };

    document.body.classList.add('is-dragging');
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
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
    clipEl.setAttribute('aria-selected', String(selectionId === clip.id));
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
    row.style.height = `${laneCount * ROW_H}px`;

    const label = el('div', 'tl__label');
    const swatch = el('span', 'tl__swatch');
    swatch.dataset.type = track.type;
    const name = el('span', 'tl__name', track.name);
    name.title = track.name;
    const count = el('span', 'tl__count', String(track.clips.length));
    label.append(swatch, name, count);

    const flags = el('span', 'tl__flags');
    const flag = (key, iconName, labelText, on) => {
      const button = el('button', 'tl__flag');
      button.type = 'button';
      button.innerHTML = icon(iconName, 12);
      button.title = `${on ? 'Turn off' : 'Turn on'} ${labelText.toLowerCase()}`;
      button.setAttribute('aria-label', `${on ? 'Turn off' : 'Turn on'} ${labelText.toLowerCase()} for ${track.name ?? track.id}`);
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
      flag('hidden', track.hidden ? 'eyeOff' : 'eye', 'Visibility', Boolean(track.hidden));
    }
    flag('solo', 'solo', 'Solo', Boolean(track.solo));
    flag('locked', track.locked ? 'lock' : 'unlock', 'Lock', Boolean(track.locked));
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
        if (event.buttons !== 1) return;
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
      node.setAttribute('aria-selected', String(active));
    }
  }

  return {
    setTime,
    setSelection,
    dispose() {
      for (const off of cleanup) off();
      cleanup.length = 0;
      root.replaceChildren();
    },
  };
}
