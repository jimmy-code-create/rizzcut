/**
 * Inspector: project settings when nothing is selected, clip properties when a
 * clip is. Every control writes through the document, so an edit either lands
 * as a valid timeline or is rejected with the validator's reason.
 */

import { CANVAS_SIZES, FONT_VALUES, WEIGHT_VALUES } from '../timeline/validate.js';
import { sampleClipProps } from '../timeline/model.js';
import { icon } from './icons.js';

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const TEXTURE = { text: 'Text', video: 'Video', image: 'Image', audio: 'Audio' };

const PRESET_FONTS = {
  sans: 'var(--sans)',
  serif: 'Georgia, serif',
  mono: 'var(--mono)',
  condensed: 'Arial Narrow, Impact, sans-serif',
};

const STYLE_PRESETS = [
  { name: 'Editorial', style: { font: 'serif', weight: 500, lineHeight: 1.02, color: '#F2EFE8' } },
  { name: 'Brutalist', style: { font: 'condensed', weight: 900, lineHeight: 0.9, color: '#F2C14E' } },
  { name: 'Terminal', style: { font: 'mono', weight: 500, lineHeight: 1.1, color: '#C8FF5A' } },
  { name: 'Cinema', style: { font: 'sans', weight: 300, lineHeight: 1.3, color: '#F2EFE8' } },
  { name: 'Signal', style: { font: 'sans', weight: 800, lineHeight: 1, color: '#4D9DFF' } },
];

const GRADE_PRESETS = [
  { name: 'None', grade: null },
  { name: 'Punch', grade: { contrast: 0.14, saturation: 0.2 } },
  { name: 'Noir', grade: { saturation: -1, contrast: 0.24 } },
  { name: 'Warm film', grade: { temperature: 0.3, contrast: 0.08, grain: 0.2, vignette: 0.22 } },
  { name: 'Teal & orange', grade: { temperature: 0.16, contrast: 0.16, saturation: 0.1, hue: 6 } },
  { name: 'Faded', grade: { contrast: -0.14, saturation: -0.28, brightness: 0.06, vignette: 0.32 } },
];

const MASK_PRESETS = [
  { name: 'Left half', mask: { shape: 'rect', x: 0, y: 0, w: 0.5, h: 1, feather: 0.01 } },
  { name: 'Right half', mask: { shape: 'rect', x: 0.5, y: 0, w: 0.5, h: 1, feather: 0.01 } },
  { name: 'Top half', mask: { shape: 'rect', x: 0, y: 0, w: 1, h: 0.5, feather: 0.01 } },
  { name: 'Circle', mask: { shape: 'ellipse', x: 0.25, y: 0.15, w: 0.5, h: 0.7, feather: 0.06 } },
  { name: 'Diagonal', mask: { shape: 'polygon', x: 0, y: 0, w: 1, h: 1, feather: 0.02, points: [[0, 0], [1, 0], [0, 1]] } },
];

const SPEED_RAMPS = [
  { name: 'Slow to fast', list: [{ t: 0, v: 0.4 }, { t: 2000, v: 2 }] },
  { name: 'Fast to slow', list: [{ t: 0, v: 2 }, { t: 2000, v: 0.35 }] },
  { name: 'Freeze then go', list: [{ t: 0, v: 0.05 }, { t: 500, v: 0.05 }, { t: 1200, v: 1 }] },
];

const BLEND_OPTIONS = [
  ['normal', 'Normal'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['overlay', 'Overlay'],
  ['darken', 'Darken'], ['lighten', 'Lighten'], ['color-dodge', 'Colour dodge'], ['color-burn', 'Colour burn'],
  ['hard-light', 'Hard light'], ['soft-light', 'Soft light'], ['difference', 'Difference'], ['exclusion', 'Exclusion'],
];

const KEYFRAME_LABELS = {
  opacity: 'Opacity',
  volume: 'Volume',
  x: 'Position X',
  y: 'Position Y',
  scale: 'Scale',
  rotate: 'Rotation',
  speed: 'Speed',
};

// Which keyframe property the panel is focused on. Kept outside the build so the
// choice survives the rebuild that every edit triggers.
let keyframeProp = 'scale';

// Replacing the panel removes focused fields, and browsers may fire `change`
// after removal. Every field remembers which inspector build it belongs to, so
// a late event from a replaced panel can never write to the document.
let inspectorBuild = 0;

/* -------------------------------------------------------------------------- */
/* controls                                                                   */
/* -------------------------------------------------------------------------- */

function numberInput(value, { min, max, step = 1, unit }, onCommit) {
  const build = inspectorBuild;
  const wrap = el('span', 'inp-wrap');
  const input = el('input', 'inp inp--num');
  input.type = 'number';
  input.value = String(value);
  if (min !== undefined) input.min = String(min);
  if (max !== undefined) input.max = String(max);
  input.step = String(step);
  input.addEventListener('change', () => {
    if (build !== inspectorBuild) return;
    const next = Number(input.value);
    if (!Number.isFinite(next)) {
      input.value = String(value);
      return;
    }
    onCommit(next);
  });
  wrap.append(input);
  if (unit) wrap.append(el('span', 'inp-unit', unit));
  return wrap;
}

function textInput(value, onCommit, { multiline = false, maxLength, placeholder } = {}) {
  const build = inspectorBuild;
  const input = el(multiline ? 'textarea' : 'input', multiline ? 'inp inp--area' : 'inp');
  if (multiline) input.rows = 3;
  else input.type = 'text';
  input.value = value ?? '';
  if (maxLength) input.maxLength = maxLength;
  if (placeholder) input.placeholder = placeholder;
  input.addEventListener('keydown', (event) => {
    if (!multiline && event.key === 'Enter') {
      event.preventDefault();
      input.blur();
    }
  });
  input.addEventListener('change', () => {
    if (build !== inspectorBuild) return;
    onCommit(input.value);
  });
  return input;
}

function selectInput(value, options, onCommit) {
  const build = inspectorBuild;
  const select = el('select', 'inp inp--select');
  for (const option of options) {
    const node = el('option', null, option.label);
    node.value = String(option.value);
    if (String(option.value) === String(value)) node.selected = true;
    select.append(node);
  }
  select.addEventListener('change', () => {
    if (build !== inspectorBuild) return;
    onCommit(select.value);
  });
  return select;
}

function segment(options, value, onPick) {
  const wrap = el('div', 'seg');
  for (const option of options) {
    const button = el('button', 'seg__btn', option.label);
    button.type = 'button';
    if (String(option.value) === String(value)) button.classList.add('is-active');
    button.addEventListener('click', () => onPick(option.value));
    wrap.append(button);
  }
  return wrap;
}

function colorInput(value, onPick) {
  const build = inspectorBuild;
  const wrap = el('span', 'color-field');
  const input = el('input', 'color-field__swatch');
  input.type = 'color';
  input.value = String(value || '#07070B').toLowerCase();
  input.setAttribute('aria-label', 'Colour');
  input.addEventListener('change', () => {
    if (build !== inspectorBuild) return;
    onPick(input.value.toUpperCase());
  });
  wrap.append(input, el('span', 'color-field__hex', String(value || '#07070B').toUpperCase()));
  return wrap;
}

function field(label, control, hint) {
  const row = el('div', 'field');
  row.append(el('span', 'field__label', label), control);
  if (hint) row.append(el('span', 'field__hint', hint));
  return row;
}

function section(title, meta) {
  const wrap = el('section', 'insp');
  const head = el('header', 'insp__head');
  head.append(el('h3', 'insp__title', title));
  if (meta) head.append(el('span', 'insp__meta', meta));
  wrap.append(head);
  const body = el('div', 'insp__body');
  wrap.append(body);
  return { wrap, body };
}

function actionButton(label, iconName, onClick, tone) {
  const button = el('button', `btn btn--sm${tone ? ` btn--${tone}` : ''}`);
  button.type = 'button';
  if (iconName) button.innerHTML = icon(iconName, 13);
  button.append(el('span', null, label));
  button.addEventListener('click', onClick);
  return button;
}

/* -------------------------------------------------------------------------- */
/* inspector                                                                  */
/* -------------------------------------------------------------------------- */

export function createInspector({
  root,
  project,
  clip,
  track,
  library,
  doc,
  getTime,
  onStatus,
  onSave,
  onNewProject,
}) {
  inspectorBuild += 1;
  root.replaceChildren();
  if (!project) {
    root.append(el('p', 'insp-empty', 'No project loaded.'));
    return;
  }

  function report(result, message) {
    if (result?.ok) onStatus?.({ tone: 'ok', message });
    else onStatus?.({ tone: 'error', message: result?.message ?? 'That edit was rejected' });
  }

  const animations = library.assets.filter((asset) => asset.category === 'text-animation');
  const transitions = library.assets.filter((asset) => asset.category === 'transition');

  /* ------------------------------------------------------------------ project */

  function renderProject() {
    const head = el('div', 'insp-project');
    head.append(el('span', 'eyebrow', 'Sequence'));
    head.append(el('h2', 'insp-project__name', project.name));
    head.append(el('p', 'insp-project__id', `${project.id} · ${doc.source || 'unsaved'}`));
    root.append(head);

    const settings = section('Project settings');
    settings.body.append(
      field('Name', textInput(project.name, (value) => {
        report(doc.setProjectSettings({ name: value }), 'Project renamed');
      }, { maxLength: 120 })),
      field('Format', segment([
        { value: '16:9', label: '16:9' },
        { value: '9:16', label: '9:16' },
        { value: '1:1', label: '1:1' },
        { value: '4:5', label: '4:5' },
      ], project.canvas.aspect, (aspect) => {
        report(doc.setProjectSettings({ aspect }), `Canvas set to ${aspect}`);
      }), 'Positions are normalized, so switching format keeps the layout.'),
    );

    const grid = el('div', 'insp-grid');
    grid.append(
      field('Frame rate', selectInput(project.canvas.fps, [
        { value: 24, label: '24 fps' },
        { value: 25, label: '25 fps' },
        { value: 30, label: '30 fps' },
        { value: 50, label: '50 fps' },
        { value: 60, label: '60 fps' },
      ], (fps) => {
        report(doc.setProjectSettings({ fps: Number(fps) }), `Frame rate ${fps} fps`);
      })),
      field('Duration', numberInput(project.duration, { min: 500, max: 600000, step: 100, unit: 'ms' }, (duration) => {
        report(doc.setProjectSettings({ duration }), `Sequence ${duration} ms`);
      })),
    );
    settings.body.append(grid);

    const swatches = el('div', 'bg-row');
    for (const hex of ['#07070B', '#0B0B12', '#101820', '#141014', '#0E1512']) {
      const button = el('button', 'bg-swatch');
      button.type = 'button';
      button.style.background = hex;
      button.title = hex;
      if (project.canvas.background.toUpperCase() === hex) button.classList.add('is-active');
      button.addEventListener('click', () => {
        report(doc.setProjectSettings({ background: hex }), `Background ${hex}`);
      });
      swatches.append(button);
    }
    settings.body.append(field('Background', swatches));
    settings.body.append(field('Custom', colorInput(project.canvas.background, (hex) => {
      report(doc.setProjectSettings({ background: hex }), `Background ${hex}`);
    })));
    root.append(settings.wrap);

    const info = section('Sequence stats');
    const stats = el('dl', 'stats');
    const rows = [
      ['Canvas', `${project.canvas.aspect} · ${CANVAS_SIZES[project.canvas.aspect]?.width ?? 1920} × ${CANVAS_SIZES[project.canvas.aspect]?.height ?? 1080}`],
      ['Length', `${(project.duration / 1000).toFixed(2)} s`],
      ['Tracks', String(project.tracks.length)],
      ['Clips', String(doc.clipCount)],
      ['Media', String(project.media?.length ?? 0)],
      ['Validator', doc.validation.ok ? `${doc.validation.warnings.length} warning${doc.validation.warnings.length === 1 ? '' : 's'}` : 'errors'],
    ];
    for (const [key, value] of rows) {
      const row = el('div');
      row.append(el('dt', null, key), el('dd', null, value));
      stats.append(row);
    }
    info.body.append(stats);
    root.append(info.wrap);

    if (!doc.validation.ok) {
      const problems = section('Problems', String(doc.validation.errors.length));
      const list = el('ul', 'problems');
      for (const error of doc.validation.errors.slice(0, 5)) {
        list.append(el('li', null, `${error.path || 'project'}: ${error.message}`));
      }
      problems.body.append(list);
      root.append(problems.wrap);
    }

    const actions = section('Project file');
    actions.body.append(el('p', 'insp-note', 'The project is a JSON file. Save it, reopen it here, or hand it to another tool.'));
    const row = el('div', 'btn-row');
    row.append(
      actionButton('Save JSON', 'download', () => onSave?.(), 'accent'),
      actionButton('New project…', 'plus', () => onNewProject?.()),
    );
    actions.body.append(row);
    root.append(actions.wrap);
  }

  /* --------------------------------------------------------------------- clip */

  function renderClip() {
    const head = el('div', 'insp-clip');
    const tag = el('span', 'insp-clip__tag', TEXTURE[clip.type] ?? clip.type);
    tag.dataset.type = clip.type;
    const sourceItem = (project.media ?? []).find((entry) => entry.id === clip.media);
    const title = el('div', 'insp-clip__title');
    title.append(el('strong', null, clip.type === 'text'
      ? String(clip.text).split('\n')[0]
      : clip.type === 'audio'
        ? (library.byId.get(clip.sound?.asset)?.name ?? 'Sound')
        : (sourceItem?.name ?? clip.media ?? clip.id)));
    title.append(el('span', 'insp-clip__id', `${clip.id} · ${track.name}`));

    const tools = el('div', 'insp-clip__tools');
    const duplicate = el('button', 'icon-btn');
    duplicate.type = 'button';
    duplicate.title = 'Duplicate clip (Ctrl+D)';
    duplicate.innerHTML = icon('copy', 14);
    duplicate.addEventListener('click', () => report(doc.duplicateClip(clip.id), 'Clip duplicated'));
    const remove = el('button', 'icon-btn icon-btn--danger');
    remove.type = 'button';
    remove.title = 'Delete clip (Del)';
    remove.innerHTML = icon('trash', 14);
    remove.addEventListener('click', () => report(doc.deleteClip(clip.id), 'Clip deleted'));
    tools.append(duplicate, remove);
    head.append(tag, title, tools);
    root.append(head);

    const timing = section('Timing', clip.type === 'audio' ? 'Audio' : 'Clip');
    const timingGrid = el('div', 'insp-grid');
    timingGrid.append(
      field('Start', numberInput(clip.start, { min: 0, max: project.duration, step: 50, unit: 'ms' }, (start) => {
        report(doc.updateClip(clip.id, { start }), 'Clip moved');
      })),
      field('Duration', numberInput(clip.duration, { min: 100, max: project.duration, step: 50, unit: 'ms' }, (duration) => {
        report(doc.updateClip(clip.id, { duration }), 'Clip duration changed');
      })),
    );
    timing.body.append(timingGrid);
    timing.body.append(el('p', 'insp-note', `Ends at ${(clip.start + clip.duration) / 1000}s · ${clip.duration} ms long`));
    const split = actionButton('Split at playhead', 'razor', () => {
      report(doc.splitClip(clip.id, getTime()), 'Clip split');
    });
    split.classList.add('is-full');
    timing.body.append(split);

    const quick = el('div', 'btn-row btn-row--wrap');
    if (clip.type === 'video') {
      quick.append(actionButton('Freeze frame', 'safe', () => {
        report(doc.freezeFrame(clip.id, getTime()), 'Frame frozen');
      }));
      quick.append(actionButton(clip.reverse ? 'Play forward' : 'Reverse', 'transition', () => {
        report(doc.reverseClip(clip.id), 'Direction changed');
      }));
      quick.append(actionButton('Detach audio', 'wave', () => {
        report(doc.detachAudio(clip.id), 'Audio detached to its own clip');
      }));
    }
    if (clip.type !== 'audio') {
      quick.append(actionButton('Rotate 90°', 'reset', () => {
        const rotate = (((clip.transform?.rotate ?? 0) + 90) % 360);
        report(doc.updateClip(clip.id, { transform: { ...(clip.transform ?? {}), rotate } }), 'Rotated 90°');
      }));
      quick.append(actionButton('Mirror', 'copy', () => {
        const next = clip.flip === 'horizontal' || clip.flip === 'both' ? 'none' : 'horizontal';
        report(doc.updateClip(clip.id, { flip: next }), next === 'none' ? 'Mirror removed' : 'Mirrored');
      }));
    }
    if (quick.childElementCount) timing.body.append(quick);
    root.append(timing.wrap);

    if (clip.type === 'text') {
      const content = section('Text');
      content.body.append(field('Content', textInput(clip.text, (text) => {
        report(doc.updateClip(clip.id, { text }), 'Text updated');
      }, { multiline: true, maxLength: 500 })));

      const styleChips = el('div', 'preset-chips');
      for (const preset of STYLE_PRESETS) {
        const chip = el('button', 'preset-chip');
        chip.type = 'button';
        chip.title = `${preset.name} type treatment`;
        const active = clip.style.font === preset.style.font
          && clip.style.weight === preset.style.weight
          && clip.style.color.toUpperCase() === preset.style.color;
        if (active) chip.classList.add('is-active');
        const sample = el('span', 'preset-chip__sample', 'Aa');
        sample.style.fontFamily = PRESET_FONTS[preset.style.font];
        sample.style.fontWeight = String(preset.style.weight);
        sample.style.color = preset.style.color;
        chip.append(sample, el('span', 'preset-chip__name', preset.name));
        chip.addEventListener('click', () => {
          report(
            doc.updateClip(clip.id, { style: { ...clip.style, ...preset.style } }),
            `${preset.name} style applied`,
          );
        });
        styleChips.append(chip);
      }
      content.body.append(field('Style', styleChips, 'Type treatments change font, weight, colour and leading.'));

      content.body.append(field('Font', selectInput(clip.style.font, FONT_VALUES.map((font) => ({
        value: font,
        label: { sans: 'Sans', serif: 'Serif', mono: 'Mono', condensed: 'Condensed' }[font] ?? font,
      })), (font) => {
        report(doc.updateClip(clip.id, { style: { ...clip.style, font } }), 'Font changed');
      })));
      const styleGrid = el('div', 'insp-grid');
      styleGrid.append(
        field('Size', numberInput(clip.style.size, { min: 0.02, max: 0.35, step: 0.005, unit: '×h' }, (size) => {
          report(doc.updateClip(clip.id, { style: { ...clip.style, size } }), 'Text size changed');
        })),
        field('Weight', selectInput(clip.style.weight, WEIGHT_VALUES.map((weight) => ({
          value: weight,
          label: String(weight),
        })), (weight) => {
          report(doc.updateClip(clip.id, { style: { ...clip.style, weight: Number(weight) } }), 'Weight changed');
        })),
      );
      content.body.append(styleGrid);
      content.body.append(field('Colour', colorInput(clip.style.color, (color) => {
        report(doc.updateClip(clip.id, { style: { ...clip.style, color } }), 'Text colour changed');
      })));
      content.body.append(field('Align', segment([
        { value: 'left', label: 'Left' },
        { value: 'center', label: 'Center' },
        { value: 'right', label: 'Right' },
      ], clip.style.align, (align) => {
        report(doc.updateClip(clip.id, { style: { ...clip.style, align } }), 'Alignment changed');
      })));
      content.body.append(field('Line height', numberInput(clip.style.lineHeight ?? 1.15, {
        min: 0.8, max: 2.5, step: 0.01,
      }, (lineHeight) => {
        report(doc.updateClip(clip.id, { style: { ...clip.style, lineHeight } }), 'Line height changed');
      })));
      root.append(content.wrap);

      const box = section('Text box');
      const boxGrid = el('div', 'insp-grid');
      boxGrid.append(
        field('X', numberInput(Math.round(clip.box.x * 100), { min: 0, max: 100, step: 1, unit: '%' }, (value) => {
          report(doc.updateClip(clip.id, { box: { ...clip.box, x: value / 100 } }), 'Box moved');
        })),
        field('Y', numberInput(Math.round(clip.box.y * 100), { min: 0, max: 100, step: 1, unit: '%' }, (value) => {
          report(doc.updateClip(clip.id, { box: { ...clip.box, y: value / 100 } }), 'Box moved');
        })),
      );
      boxGrid.append(field('Width', numberInput(Math.round(clip.box.width * 100), {
        min: 5, max: 100, step: 1, unit: '%',
      }, (value) => {
        report(doc.updateClip(clip.id, { box: { ...clip.box, width: value / 100 } }), 'Box width changed');
      })));
      boxGrid.append(field('Vertical', selectInput(clip.box.valign, [
        { value: 'top', label: 'Top' },
        { value: 'middle', label: 'Middle' },
        { value: 'bottom', label: 'Bottom' },
      ], (valign) => {
        report(doc.updateClip(clip.id, { box: { ...clip.box, valign } }), 'Vertical anchor changed');
      })));
      box.body.append(boxGrid);
      root.append(box.wrap);
    }

    if (clip.type === 'video' || clip.type === 'image') {
      const media = section('Source');
      const item = (project.media ?? []).find((entry) => entry.id === clip.media);
      media.body.append(field('Media', el('span', 'insp-value', item?.name ?? clip.media ?? '—')));
      media.body.append(field('Fit', selectInput(clip.fit ?? 'cover', [
        { value: 'cover', label: 'Cover' },
        { value: 'contain', label: 'Contain' },
        { value: 'stretch', label: 'Stretch' },
      ], (fit) => {
        report(doc.updateClip(clip.id, { fit }), 'Fit changed');
      })));
      root.append(media.wrap);
    }

    if (clip.type === 'text') {
      const animate = section('Animate in', clip.animateIn ? 'text animation' : 'none');
      animate.body.append(field('Preset', selectInput(clip.animateIn?.asset ?? '', [
        { value: '', label: 'None' },
        ...animations.map((asset) => ({ value: asset.id, label: asset.name })),
      ], (assetId) => {
        report(doc.setAnimation(clip.id, 'animateIn', assetId || null, clip.animateIn?.duration), assetId ? 'Entrance applied' : 'Entrance removed');
      })));
      if (clip.animateIn) {
        animate.body.append(field('Duration', numberInput(clip.animateIn.duration, {
          min: 50, max: Math.min(3000, clip.duration), step: 10, unit: 'ms',
        }, (duration) => {
          report(doc.updateClip(clip.id, { animateIn: { ...clip.animateIn, duration } }), 'Entrance duration changed');
        })));
        animate.body.append(...paramFields(clip.animateIn.asset, clip.animateIn.params ?? {}, (params) => {
          report(doc.updateClip(clip.id, { animateIn: { ...clip.animateIn, params } }), 'Entrance parameter changed');
        }));
      }
      root.append(animate.wrap);
    }

    if (clip.type !== 'audio') {
      const transition = section('Transition in', clip.transitionIn ? 'transition' : 'none');
      transition.body.append(field('Preset', selectInput(clip.transitionIn?.asset ?? '', [
        { value: '', label: 'None' },
        ...transitions.map((asset) => ({ value: asset.id, label: asset.name })),
      ], (assetId) => {
        report(doc.setAnimation(clip.id, 'transitionIn', assetId || null, clip.transitionIn?.duration), assetId ? 'Transition applied' : 'Transition removed');
      }), 'The clip overlaps the previous one by the transition length.'));
      if (clip.transitionIn) {
        transition.body.append(field('Duration', numberInput(clip.transitionIn.duration, {
          min: 100, max: Math.min(2000, clip.duration), step: 10, unit: 'ms',
        }, (duration) => {
          report(doc.updateClip(clip.id, { transitionIn: { ...clip.transitionIn, duration } }), 'Transition duration changed');
        })));
        transition.body.append(...paramFields(clip.transitionIn.asset, clip.transitionIn.params ?? {}, (params) => {
          report(doc.updateClip(clip.id, { transitionIn: { ...clip.transitionIn, params } }), 'Transition parameter changed');
        }));
      }
      root.append(transition.wrap);
    }

    if (clip.type === 'audio' && clip.sound) {
      const audio = section('Sound', library.byId.get(clip.sound.asset)?.name ?? 'SFX');
      const audioGrid = el('div', 'insp-grid');
      audioGrid.append(
        field('Volume', numberInput(clip.volume ?? 1, { min: 0, max: 2, step: 0.05 }, (volume) => {
          report(doc.updateClip(clip.id, { volume }), 'Volume changed');
        })),
        field('Fade in', numberInput(clip.fadeIn ?? 0, { min: 0, max: 10000, step: 50, unit: 'ms' }, (fadeIn) => {
          report(doc.updateClip(clip.id, { fadeIn }), 'Fade in changed');
        })),
      );
      audioGrid.append(field('Fade out', numberInput(clip.fadeOut ?? 0, {
        min: 0, max: 10000, step: 50, unit: 'ms',
      }, (fadeOut) => {
        report(doc.updateClip(clip.id, { fadeOut }), 'Fade out changed');
      })));
      audio.body.append(audioGrid);
      audio.body.append(...paramFields(clip.sound.asset, clip.sound.params ?? {}, (params) => {
        report(doc.updateClip(clip.id, { sound: { ...clip.sound, params } }), 'Sound parameter changed');
      }));
      root.append(audio.wrap);
    }

    if (clip.type !== 'audio') {
      const transform = section('Transform');
      transform.body.append(field('Opacity', numberInput(clip.opacity ?? 1, {
        min: 0, max: 1, step: 0.05,
      }, (opacity) => {
        report(doc.updateClip(clip.id, { opacity }), 'Opacity changed');
      })));
      const transformGrid = el('div', 'insp-grid');
      transformGrid.append(field('Scale', numberInput(clip.transform?.scale ?? 1, {
        min: 0.05, max: 8, step: 0.01,
      }, (scale) => {
        report(doc.updateClip(clip.id, { transform: { ...(clip.transform ?? {}), scale } }), 'Scale changed');
      })));
      transformGrid.append(field('Rotate', numberInput(clip.transform?.rotate ?? 0, {
        min: -360, max: 360, step: 1, unit: '°',
      }, (rotate) => {
        report(doc.updateClip(clip.id, { transform: { ...(clip.transform ?? {}), rotate } }), 'Rotation changed');
      })));
      transform.body.append(transformGrid);

      transform.body.append(field('Blend', selectInput(clip.blend ?? 'normal', BLEND_OPTIONS.map(([value, label]) => ({
        value,
        label,
      })), (blend) => {
        report(doc.updateClip(clip.id, { blend: blend === 'normal' ? undefined : blend }), blend === 'normal' ? 'Normal blending' : `Blend: ${blend}`);
      }), 'Blends this clip with the tracks underneath it.'));
      root.append(transform.wrap);
    }

    if (clip.type !== 'audio') {
      renderMotion();
      renderCrop();
      renderColour();
      renderMask();
      renderKey();
      renderKeyframes();
    }
    if (clip.type === 'audio' && !clip.sound) renderAudio();
  }

  /* ---------------------------------------------------------------- effects */

  function hasKey(prop) {
    return Boolean(clip.keyframes?.[prop]?.length);
  }

  function patchFor(prop, value) {
    if (prop === 'speed') return { speed: value };
    if (['x', 'y', 'scale', 'rotate'].includes(prop)) {
      return { transform: { ...(clip.transform ?? {}), [prop]: value } };
    }
    return { [prop]: value };
  }

  /** Editing a property that is already keyed writes a keyframe at the playhead. */
  function writeValue(prop, value, message) {
    if (hasKey(prop)) {
      report(doc.setKeyframe(clip.id, prop, value, getTime()), `${message} · keyframe`);
      return;
    }
    report(doc.updateClip(clip.id, patchFor(prop, value)), message);
  }

  function currentValue(prop) {
    const local = Math.min(Math.max(getTime() - clip.start, 0), clip.duration);
    const props = sampleClipProps(clip, local);
    if (prop === 'speed') return clip.speed ?? 1;
    return props[prop] ?? 0;
  }

  function renderMotion() {
    if (clip.type !== 'video') return;
    const motion = section('Speed & motion', clip.freeze ? 'frozen' : clip.reverse ? 'reverse' : 'video');
    const grid = el('div', 'insp-grid');
    grid.append(field('Speed', numberInput(clip.speed ?? 1, {
      min: 0.25, max: 4, step: 0.05, unit: '×',
    }, (speed) => writeValue('speed', speed, `Speed ${speed}×`))));
    grid.append(field('Frame', selectInput(clip.freeze ? 'freeze' : clip.reverse ? 'reverse' : 'normal', [
      { value: 'normal', label: 'Normal' },
      { value: 'reverse', label: 'Reversed' },
      { value: 'freeze', label: 'Frozen' },
    ], (value) => {
      if (value === 'normal') report(doc.updateClip(clip.id, { reverse: undefined, freeze: undefined }), 'Normal playback');
      else if (value === 'freeze') report(doc.updateClip(clip.id, { freeze: true }), 'Frame frozen');
      else report(doc.updateClip(clip.id, { reverse: true, freeze: undefined }), 'Clip reversed');
    })));
    motion.body.append(grid);

    const chips = el('div', 'preset-chips');
    for (const preset of SPEED_RAMPS) {
      const chip = el('button', 'preset-chip preset-chip--text');
      chip.type = 'button';
      chip.append(el('span', 'preset-chip__name', preset.name));
      chip.addEventListener('click', () => {
        const seen = new Set();
        const list = preset.list
          .map((keyframe) => ({ t: Math.min(keyframe.t, clip.duration), v: keyframe.v, ease: 'easeInOut' }))
          .filter((keyframe) => {
            if (seen.has(keyframe.t)) return false;
            seen.add(keyframe.t);
            return true;
          });
        report(doc.updateClip(clip.id, {
          keyframes: { ...(clip.keyframes ?? {}), speed: list },
        }), `Speed ramp: ${preset.name}`);
      });
      chips.append(chip);
    }
    motion.body.append(field('Ramps', chips, 'A speed ramp keyframes the playback rate across the clip.'));

    if (clip.keyframes?.speed) {
      motion.body.append(el('p', 'insp-note', `${clip.keyframes.speed.length} speed keyframes · ${clip.keyframes.speed.map((k) => `${(k.t / 1000).toFixed(1)}s→${k.v}×`).join(' · ')}`));
      motion.body.append(actionButton('Clear speed ramp', 'trash', () => {
        report(doc.clearKeyframes(clip.id, 'speed'), 'Speed ramp cleared');
      }));
    }
    root.append(motion.wrap);
  }

  function renderCrop() {
    const crop = clip.crop;
    const wrap = section('Crop, flip & rotate', crop ? 'cropped' : 'full frame');
    if (!crop) {
      wrap.body.append(actionButton('Start cropping', 'fit', () => {
        report(doc.updateClip(clip.id, { crop: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } }), 'Crop added');
      }, 'accent'));
    } else {
      const grid = el('div', 'insp-grid insp-grid--4');
      for (const key of ['x', 'y', 'w', 'h']) {
        grid.append(field(key.toUpperCase(), numberInput(Math.round(crop[key] * 100), {
          min: 0, max: 100, step: 1, unit: '%',
        }, (value) => {
          const next = { ...crop, [key]: value / 100 };
          const message = doc.updateClip(clip.id, { crop: next });
          report(message, 'Crop changed');
        })));
      }
      wrap.body.append(grid);
      wrap.body.append(actionButton('Reset crop', 'reset', () => {
        report(doc.updateClip(clip.id, { crop: undefined }), 'Crop reset');
      }));
    }

    wrap.body.append(field('Flip', segment([
      { value: 'none', label: 'None' },
      { value: 'horizontal', label: 'H' },
      { value: 'vertical', label: 'V' },
      { value: 'both', label: 'Both' },
    ], clip.flip ?? 'none', (flip) => {
      report(doc.updateClip(clip.id, { flip: flip === 'none' ? undefined : flip }), 'Flip changed');
    })));
    const rotation = clip.transform?.rotate ?? 0;
    wrap.body.append(field('Rotation', numberInput(rotation, { min: -360, max: 360, step: 1, unit: '°' }, (rotate) => writeValue('rotate', rotate, 'Rotation changed'))));
    root.append(wrap.wrap);
  }

  function renderColour() {
    const grade = clip.grade ?? {};
    const wrap = section('Colour', clip.grade ? 'graded' : 'none');

    const chips = el('div', 'preset-chips');
    for (const preset of GRADE_PRESETS) {
      const chip = el('button', 'preset-chip preset-chip--text');
      chip.type = 'button';
      chip.append(el('span', 'preset-chip__name', preset.name));
      const active = preset.grade
        ? JSON.stringify(preset.grade) === JSON.stringify(clip.grade)
        : !clip.grade;
      if (active) chip.classList.add('is-active');
      chip.addEventListener('click', () => {
        report(doc.updateClip(clip.id, { grade: preset.grade ?? undefined }), `${preset.name} look applied`);
      });
      chips.append(chip);
    }
    wrap.body.append(field('Look', chips));

    if (clip.grade) {
      const settings = [
        ['brightness', 'Brightness', -1, 1],
        ['contrast', 'Contrast', -1, 1],
        ['saturation', 'Saturation', -1, 1],
        ['temperature', 'Temperature', -1, 1],
        ['hue', 'Hue', -180, 180],
        ['vignette', 'Vignette', 0, 1],
        ['grain', 'Grain', 0, 1],
      ];
      const grid = el('div', 'insp-grid');
      for (const [key, label, min, max] of settings) {
        grid.append(field(label, numberInput(grade[key] ?? 0, { min, max, step: key === 'hue' ? 1 : 0.01 }, (value) => {
          report(doc.updateClip(clip.id, { grade: { ...grade, [key]: value } }), `${label} ${value}`);
        })));
      }
      wrap.body.append(grid);
      wrap.body.append(actionButton('Reset colour', 'reset', () => {
        report(doc.updateClip(clip.id, { grade: undefined }), 'Colour reset');
      }));
    } else {
      wrap.body.append(actionButton('Enable colour grading', 'sliders', () => {
        report(doc.updateClip(clip.id, { grade: { contrast: 0.1, saturation: 0.12 } }), 'Colour grading on');
      }));
    }
    root.append(wrap.wrap);
  }

  function renderMask() {
    const mask = clip.mask;
    const wrap = section('Mask', mask ? mask.shape : 'none');
    const chips = el('div', 'preset-chips');
    for (const preset of MASK_PRESETS) {
      const chip = el('button', 'preset-chip preset-chip--text');
      chip.type = 'button';
      chip.append(el('span', 'preset-chip__name', preset.name));
      chip.title = `${preset.name} mask`;
      chip.addEventListener('click', () => {
        report(doc.updateClip(clip.id, { mask: { ...preset.mask } }), `${preset.name} mask applied`);
      });
      chips.append(chip);
    }
    wrap.body.append(field('Shapes', chips, 'Masks cut the clip to a shape; invert them for a reveal or a split screen.'));

    if (mask) {
      wrap.body.append(field('Shape', selectInput(mask.shape, [
        { value: 'rect', label: 'Rectangle' },
        { value: 'ellipse', label: 'Ellipse' },
        { value: 'triangle', label: 'Triangle' },
        { value: 'polygon', label: 'Polygon (custom)' },
      ], (shape) => {
        const next = { ...mask, shape };
        if (shape === 'polygon' && !next.points) next.points = [[0.08, 0.08], [0.92, 0.22], [0.7, 0.94], [0.12, 0.78]];
        report(doc.updateClip(clip.id, { mask: next }), 'Mask shape changed');
      })));

      if (mask.shape !== 'polygon') {
        const grid = el('div', 'insp-grid insp-grid--4');
        for (const key of ['x', 'y', 'w', 'h']) {
          grid.append(field(key.toUpperCase(), numberInput(Math.round((mask[key] ?? 0) * 100), {
            min: -50, max: 150, step: 1, unit: '%',
          }, (value) => {
            report(doc.updateClip(clip.id, { mask: { ...mask, [key]: value / 100 } }), 'Mask moved');
          })));
        }
        wrap.body.append(grid);
        wrap.body.append(field('Rotate', numberInput(mask.rotate ?? 0, { min: -180, max: 180, step: 1, unit: '°' }, (rotate) => {
          report(doc.updateClip(clip.id, { mask: { ...mask, rotate } }), 'Mask rotated');
        })));
      } else {
        wrap.body.append(el('p', 'insp-note', `${mask.points?.length ?? 0} points · edit them in the project JSON, or pick another shape.`));
      }
      wrap.body.append(field('Feather', numberInput(mask.feather ?? 0, { min: 0, max: 0.5, step: 0.01 }, (feather) => {
        report(doc.updateClip(clip.id, { mask: { ...mask, feather } }), 'Feather changed');
      })));
      const invert = el('label', 'check');
      const invertInput = el('input');
      invertInput.type = 'checkbox';
      invertInput.checked = Boolean(mask.invert);
      invertInput.addEventListener('change', () => {
        report(doc.updateClip(clip.id, { mask: { ...mask, invert: invertInput.checked } }), 'Invert toggled');
      });
      invert.append(invertInput, el('span', null, 'Invert mask'));
      wrap.body.append(invert);
      wrap.body.append(actionButton('Remove mask', 'trash', () => {
        report(doc.updateClip(clip.id, { mask: undefined }), 'Mask removed');
      }));
    }
    root.append(wrap.wrap);
  }

  function renderKey() {
    const wrap = section('Background removal', clip.key ? 'chroma key' : 'none');
    if (!clip.key) {
      const swatch = colorInput('#00FF00', (color) => {
        report(doc.updateClip(clip.id, { key: { color, tolerance: 0.3, softness: 0.16, spill: 0.4 } }), 'Chroma key enabled');
      });
      wrap.body.append(field('Key colour', swatch, 'Pick the screen colour, then use the sliders.'));
      wrap.body.append(actionButton('Key green screen', 'eye', () => {
        report(doc.updateClip(clip.id, { key: { color: '#00FF00', tolerance: 0.3, softness: 0.16, spill: 0.4 } }), 'Chroma key enabled');
      }, 'accent'));
    } else {
      wrap.body.append(field('Key colour', colorInput(clip.key.color, (color) => {
        report(doc.updateClip(clip.id, { key: { ...clip.key, color } }), 'Key colour changed');
      })));
      const grid = el('div', 'insp-grid');
      for (const [key, label] of [['tolerance', 'Tolerance'], ['softness', 'Softness'], ['spill', 'Spill']]) {
        grid.append(field(label, numberInput(clip.key[key] ?? 0, { min: 0, max: 1, step: 0.01 }, (value) => {
          report(doc.updateClip(clip.id, { key: { ...clip.key, [key]: value } }), `${label} ${value}`);
        })));
      }
      wrap.body.append(grid);
      wrap.body.append(actionButton('Remove key', 'trash', () => {
        report(doc.updateClip(clip.id, { key: undefined }), 'Chroma key removed');
      }));
    }
    root.append(wrap.wrap);
  }

  function renderKeyframes() {
    const props = ['opacity', 'scale', 'rotate', 'x', 'y'];
    if (clip.type === 'video') props.push('speed');
    if (!props.includes(keyframeProp)) keyframeProp = 'opacity';
    const wrap = section('Keyframes', clip.keyframes ? `${Object.keys(clip.keyframes).length} animated` : 'none');

    wrap.body.append(field('Property', selectInput(keyframeProp, props.map((prop) => ({
      value: prop,
      label: KEYFRAME_LABELS[prop] ?? prop,
    })), (prop) => {
      keyframeProp = prop;
      renderInspectorNow?.();
    })));

    const value = currentValue(keyframeProp);
    const step = keyframeProp === 'speed' ? 0.05 : 0.01;
    const min = keyframeProp === 'scale' ? 0.05 : keyframeProp === 'speed' ? 0.1 : keyframeProp === 'opacity' ? 0 : -8;
    const max = keyframeProp === 'scale' ? 8 : keyframeProp === 'speed' ? 8 : keyframeProp === 'opacity' ? 1 : 8;
    wrap.body.append(field('Value', numberInput(Number(value.toFixed(3)), { min, max, step }, (next) => {
      writeValue(keyframeProp, next, `${KEYFRAME_LABELS[keyframeProp]} ${next}`);
    }), 'Changing a keyed property records a keyframe at the playhead.'));

    const row = el('div', 'btn-row');
    row.append(actionButton('Add keyframe', 'plus', () => {
      report(doc.setKeyframe(clip.id, keyframeProp, currentValue(keyframeProp), getTime()), 'Keyframe added');
    }, 'accent'));
    row.append(actionButton('Remove here', 'minus', () => {
      report(doc.removeKeyframe(clip.id, keyframeProp, getTime()), 'Keyframe removed');
    }));
    wrap.body.append(row);

    const list = clip.keyframes?.[keyframeProp] ?? [];
    if (list.length) {
      const dl = el('dl', 'kf-list');
      for (const keyframe of list) {
        const item = el('div');
        item.append(el('dt', null, `${(keyframe.t / 1000).toFixed(2)}s`), el('dd', null, String(keyframe.v)));
        const remove = el('button', 'icon-btn icon-btn--tiny');
        remove.type = 'button';
        remove.innerHTML = icon('trash', 11);
        remove.title = `Remove keyframe at ${(keyframe.t / 1000).toFixed(2)}s`;
        remove.addEventListener('click', () => {
          report(doc.removeKeyframe(clip.id, keyframeProp, clip.start + keyframe.t), 'Keyframe removed');
        });
        item.append(remove);
        dl.append(item);
      }
      wrap.body.append(dl);
    }

    if (clip.keyframes) {
      const chips = el('div', 'preset-chips');
      for (const [prop, entries] of Object.entries(clip.keyframes)) {
        const chip = el('button', 'preset-chip preset-chip--text');
        chip.type = 'button';
        chip.append(el('span', 'preset-chip__name', `${KEYFRAME_LABELS[prop] ?? prop} · ${entries.length}`));
        chip.title = `Clear ${prop} keyframes`;
        chip.append(el('span', 'preset-chip__x', '×'));
        chip.addEventListener('click', () => {
          report(doc.clearKeyframes(clip.id, prop), `${KEYFRAME_LABELS[prop] ?? prop} keyframes cleared`);
        });
        chips.append(chip);
      }
      wrap.body.append(chips);
    }
    root.append(wrap.wrap);
  }

  function renderAudio() {
    const item = (project.media ?? []).find((entry) => entry.id === clip.media);
    const wrap = section('Audio', item?.name ?? 'media');
    const grid = el('div', 'insp-grid');
    grid.append(field('Volume', numberInput(clip.volume ?? 1, { min: 0, max: 2, step: 0.05 }, (volume) => {
      report(doc.updateClip(clip.id, { volume }), 'Volume changed');
    })));
    grid.append(field('Fade in', numberInput(clip.fadeIn ?? 0, { min: 0, max: 10000, step: 50, unit: 'ms' }, (fadeIn) => {
      report(doc.updateClip(clip.id, { fadeIn }), 'Fade in changed');
    })));
    grid.append(field('Fade out', numberInput(clip.fadeOut ?? 0, { min: 0, max: 10000, step: 50, unit: 'ms' }, (fadeOut) => {
      report(doc.updateClip(clip.id, { fadeOut }), 'Fade out changed');
    })));
    grid.append(field('Trim in', numberInput(clip.trimStart ?? 0, { min: 0, max: 600000, step: 50, unit: 'ms' }, (trimStart) => {
      report(doc.updateClip(clip.id, { trimStart }), 'Trim in changed');
    })));
    wrap.body.append(grid);
    wrap.body.append(el('p', 'insp-note', 'Volume keyframes and fades are applied live and in the export.'));
    root.append(wrap.wrap);
  }

  // Re-binding the property picker needs a fresh panel; the caller supplies it.
  const renderInspectorNow = () => {
    const selection = doc.selection;
    createInspector({
      root, project: doc.raw, clip: selection?.clip ?? null, track: selection?.track ?? null,
      library, doc, getTime, onStatus, onSave, onNewProject,
    });
  };

  function paramFields(assetId, values, onPatch) {
    const asset = library.byId.get(assetId);
    if (!asset?.params?.length) return [];
    const nodes = [];
    for (const param of asset.params) {
      const value = values[param.key] ?? param.default;
      if (param.type === 'boolean') {
        const label = el('label', 'check');
        const input = el('input');
        input.type = 'checkbox';
        input.checked = Boolean(value);
        input.addEventListener('change', () => onPatch({ ...values, [param.key]: input.checked }));
        label.append(input, el('span', null, param.label ?? param.key));
        nodes.push(label);
      } else if (param.type === 'enum') {
        nodes.push(field(param.label ?? param.key, selectInput(value, (param.options ?? []).map((option) => ({
          value: option,
          label: option,
        })), (next) => onPatch({ ...values, [param.key]: next }))));
      } else {
        nodes.push(field(param.label ?? param.key, numberInput(value, {
          min: param.min,
          max: param.max,
          step: param.step,
        }, (next) => onPatch({ ...values, [param.key]: next }))));
      }
      const hint = nodes[nodes.length - 1].querySelector('.field__hint');
      if (param.description && !hint) nodes[nodes.length - 1].append(el('span', 'field__hint', param.description));
    }
    return nodes;
  }

  if (!clip) renderProject();
  else renderClip();
}
