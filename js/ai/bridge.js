/**
 * `window.motionAI` — the same operation layer, attached to the live editor.
 *
 * A browser-driving agent (or a person in the console) can build and edit
 * through this without touching the toolbar, and every call lands on the real
 * document: undo works, the inspector refreshes, the renderer redraws and the
 * JSON stays the one the validator and exporter read.
 *
 *   motionAI.apply([{ op: 'addClip', track: 'video', media: 'shot', at: 0, duration: 3000 }])
 *   motionAI.describe()
 *   motionAI.load(exampleProject)
 */

import { OPERATIONS, applyOperationsInPlace, describeProject } from './ops.js';
import { validateProject } from '../timeline/validate.js';

export function installAiBridge({ doc, catalog = null, onImport = null, onExport = null }) {
  const api = {
    version: '1.0.0',
    operations: OPERATIONS,

    get project() {
      return doc.raw;
    },

    /** Compact summary — tracks, clips, looks, keyframes, warnings. */
    describe() {
      return doc.raw ? describeProject(doc.raw) : { ok: false, error: 'no project loaded' };
    },

    validate(project) {
      const target = project ?? doc.raw;
      return target ? validateProject(target, catalog) : { ok: false, errors: [{ path: '', message: 'no project' }], warnings: [] };
    },

    /**
     * Apply an ordered list atomically. Returns { ok: false, error } without
     * changing anything if one operation would break the contract.
     */
    apply(operations) {
      let list = operations;
      if (typeof list === 'string') {
        try {
          list = JSON.parse(list);
        } catch {
          return { ok: false, error: 'operations must be an array or JSON array string' };
        }
      }
      if (!Array.isArray(list)) return { ok: false, error: 'operations must be an array' };

      const result = doc.update((draft) => {
        applyOperationsInPlace(draft, list, { catalog });
      });
      if (!result.ok) return { ok: false, error: result.message };
      return { ok: true, applied: list.length, summary: describeProject(doc.raw) };
    },

    /** Replace the document with a project object. */
    load(project) {
      const result = doc.load(project, 'AI project');
      return { ok: result.ok, errors: result.errors, warnings: result.warnings };
    },

    /** Select a clip so the inspector follows the agent. */
    select(clipId) {
      doc.selectClip(clipId ?? null);
      return { ok: true, selected: doc.selection?.clip.id ?? null };
    },

    /** Import File objects (a drop or picker result) into the bin and timeline. */
    async importFiles(files) {
      if (!onImport) return { ok: false, error: 'import is not wired in this build' };
      const list = Array.isArray(files) ? files : [...(files ?? [])];
      if (!list.length) return { ok: false, error: 'no files' };
      await onImport(list);
      return { ok: true, imported: list.length, project: describeProject(doc.raw) };
    },

    /** Record the project like the Export button does: {scale, fps, bitrate}. */
    async export(options = {}) {
      if (!onExport) return { ok: false, error: 'export is not wired in this build' };
      await onExport(options);
      return { ok: true, options, note: 'the download starts when recording finishes; progress is in the status bar' };
    },

    undo: () => doc.undo(),
    redo: () => doc.redo(),
  };

  window.motionAI = api;
  // RizzCut name; the old handle stays so existing MCP/CLI drivers keep working.
  window.rizzCut = api;
  return api;
}
