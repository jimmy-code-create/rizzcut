/**
 * Inspector: project settings when nothing is selected, clip properties when a
 * clip is. Every control writes through the document, so an edit either lands
 * as a valid timeline or is rejected with the validator's reason.
 */

import { FONT_VALUES, WEIGHT_VALUES } from '../timeline/validate.js';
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
  { name: 'Signal', style: { font: 'sans', weight: 800, lineHeight: 1, color: '#FF5A36' } },
];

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
        { value: '16:9', label: '16:9 landscape' },
        { value: '9:16', label: '9:16 vertical' },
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
      ['Canvas', `${project.canvas.aspect} · ${project.canvas.aspect === '9:16' ? '1080 × 1920' : '1920 × 1080'}`],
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

      if (clip.keyframes) {
        const keyed = Object.keys(clip.keyframes).join(', ');
        transform.body.append(el('p', 'insp-note', `Keyframes: ${keyed}`));
        transform.body.append(actionButton('Clear keyframes', 'trash', () => {
          report(doc.updateClip(clip.id, { keyframes: undefined }), 'Keyframes cleared');
        }));
      }
      root.append(transform.wrap);
    }
  }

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
