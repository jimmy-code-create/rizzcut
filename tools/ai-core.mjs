/**
 * The shared brain behind `tools/mcp.mjs` and `tools/ai.mjs`.
 *
 * One assistant object owns a working project, the asset catalogue and the
 * contract. Everything it exposes is the same operation layer a browser agent
 * gets through `js/ai/bridge.js`, so a tool result and a UI edit are the same
 * kind of change to the same JSON.
 */

import { readFile, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';

import {
  ASPECT_VALUES,
  BLEND_VALUES,
  CANVAS_SIZES,
  EASE_VALUES,
  FLIP_VALUES,
  FPS_VALUES,
  GRADE_KEYS,
  KEYFRAME_PROPS,
  MASK_SHAPES,
  TRACK_TYPES,
  catalogFromAssets,
  formatValidation,
  validateProject,
} from '../js/timeline/validate.js';
import { applyOperations, describeProject, OPERATIONS } from '../js/ai/ops.js';
import { buildProject, TEMPLATES } from '../js/project/templates.js';

const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));

export async function createAssistant(root) {
  const index = await readJson(path.join(root, 'assets/library/index.json'));
  const assets = [];
  for (const entry of index.assets) {
    assets.push(await readJson(path.join(root, 'assets/library', entry.file)));
  }
  const catalog = catalogFromAssets(assets);
  const schema = await readJson(path.join(root, 'schema/timeline.schema.json'));

  const state = {
    project: null,
    label: '',
  };

  const inside = (relative) => {
    const resolved = path.resolve(root, relative);
    if (!resolved.startsWith(path.resolve(root) + path.sep)) {
      throw new Error(`path must stay inside the project (${relative})`);
    }
    return resolved;
  };

  const adopt = (project, label) => {
    const check = validateProject(project, catalog);
    if (!check.ok) throw new Error(`project is invalid — ${formatValidation(check, 3)}`);
    state.project = project;
    state.label = label;
    return check;
  };

  const requireProject = () => {
    if (!state.project) throw new Error('no project loaded; call new_project or load_project first');
    return state.project;
  };

  return {
    root,

    /* ------------------------------------------------------------- reading */

    contract() {
      return {
        title: 'Motion timeline contract (JSON, schemaVersion 1)',
        schemaVersion: 1,
        enums: {
          aspects: ASPECT_VALUES,
          canvasSizes: CANVAS_SIZES,
          fps: FPS_VALUES,
          trackTypes: TRACK_TYPES,
          keyframeProps: KEYFRAME_PROPS,
          eases: EASE_VALUES,
          blends: BLEND_VALUES,
          maskShapes: MASK_SHAPES,
          flips: FLIP_VALUES,
          gradeKeys: GRADE_KEYS,
        },
        operations: OPERATIONS,
        templates: this.templates(),
        examples: ['01-promo-16x9.json', '02-reel-9x16.json', '03-motion-pack.json', '04-effects-lab.json', '05-ai-ops.json'],
        jsonSchema: 'schema/timeline.schema.json',
        docs: ['docs/TIMELINE.md', 'docs/AI.md'],
        randomAccess: 'Every frame is a pure function of time; there is no hidden state',
      };
    },

    operations: () => OPERATIONS,

    async listAssets({ category, query } = {}) {
      const needle = String(query ?? '').toLowerCase();
      return assets
        .filter((asset) => !category || asset.category === category)
        .filter(
          (asset) =>
            !needle ||
            [asset.id, asset.name, asset.summary, ...(asset.tags ?? [])].join(' ').toLowerCase().includes(needle),
        )
        .map((asset) => ({
          id: asset.id,
          category: asset.category,
          name: asset.name,
          summary: asset.summary,
          duration: asset.duration,
          params:
            asset.params?.map((param) => ({
              key: param.key,
              type: param.type,
              default: param.default,
              min: param.min,
              max: param.max,
              values: param.values,
            })) ?? [],
        }));
    },

    async listExamples() {
      const files = await readdir(path.join(root, 'examples'));
      return files.filter((file) => file.endsWith('.json')).sort();
    },

    async readExample(name) {
      const file = String(name);
      if (file.includes('/') || file.includes('\\') || !file.endsWith('.json')) {
        throw new Error('example name must be a plain .json file from examples/');
      }
      return readJson(path.join(root, 'examples', file));
    },

    describe() {
      const project = requireProject();
      const check = validateProject(project, catalog);
      return { ...describeProject(project), label: state.label, validation: { ok: check.ok, warnings: check.warnings } };
    },

    project: () => requireProject(),

    validate(project) {
      const target = project ?? requireProject();
      return validateProject(target, catalog);
    },

    /* -------------------------------------------------------------- editing */

    newProject(options = {}) {
      if (options.template) {
        const project = buildProject(options);
        adopt(project, `built from the "${options.template}" template`);
        return project;
      }
      const result = applyOperations(null, [{ op: 'newProject', ...options }], { catalog });
      if (!result.ok) throw new Error(result.errors[0].message);
      adopt(result.project, 'created from scratch');
      return state.project;
    },

    apply(operations) {
      const result = applyOperations(requireProject(), operations, { catalog });
      if (!result.ok) {
        const first = result.errors[0];
        const error = new Error(`operation ${first.op} (${first.name || '?'}) failed: ${first.message}`);
        error.errors = result.errors;
        throw error;
      }
      state.project = result.project;
      return { created: result.created, warnings: result.warnings, project: state.project };
    },

    load(project, label = 'loaded') {
      if (!project || typeof project !== 'object') throw new Error('load needs a project object');
      adopt(JSON.parse(JSON.stringify(project)), label);
      return this.describe();
    },

    async loadFile(relative) {
      const project = await readJson(inside(relative));
      adopt(project, relative);
      return this.describe();
    },

    async saveFile(relative) {
      const project = requireProject();
      if (!String(relative).endsWith('.json')) throw new Error('save path must end in .json');
      await writeFile(inside(relative), `${JSON.stringify(project, null, 2)}\n`, 'utf8');
      state.label = relative;
      return { path: relative, bytes: JSON.stringify(project).length };
    },

    /* --------------------------------------------------------------- output */

    schema: () => schema,

    templates: () => TEMPLATES.map(({ id, name, summary }) => ({ id, name, summary })),

    exportPlan() {
      const project = requireProject();
      return {
        note: 'This server edits and validates timelines; encoding happens in the browser editor, which owns the canvas, WebAudio graph and MediaRecorder.',
        steps: [
          'Open index.html (or run: python3 -m http.server 3000).',
          'File → Open project and pick the saved JSON, or drop it on the window.',
          'Export opens the presets: 1920×1080 / 1080×1920 / 1080×1080 / 1080×1350, 24/30/60 fps, and three quality tiers.',
        ],
        project: { name: project.name, duration: project.duration, canvas: project.canvas },
        outputs: [
          { scale: 1, label: 'Full', note: 'canvas size' },
          { scale: 0.75, label: 'Medium' },
          { scale: 0.5, label: 'Small' },
        ],
      };
    },
  };
}
