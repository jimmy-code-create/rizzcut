#!/usr/bin/env node
/**
 * A Model Context Protocol server for the timeline, over stdio.
 *
 *   node tools/mcp.mjs
 *
 * It speaks newline-delimited JSON-RPC 2.0 (and accepts Content-Length
 * framing), needs no dependencies and no network. The assistant behind it is
 * `tools/ai-core.mjs`, so the tools below, `tools/ai.mjs` and the browser's
 * `window.motionAI` are three doors to the same operation layer.
 *
 * Example MCP client config:
 *   { "mcpServers": { "motion": { "command": "node", "args": ["tools/mcp.mjs"] } } }
 */

import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { createAssistant } from './ai-core.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const assistant = await createAssistant(root);

const text = (value) => (typeof value === 'string' ? value : JSON.stringify(value, null, 2));

function ok(value) {
  return { content: [{ type: 'text', text: text(value) }] };
}

function problem(error) {
  return { content: [{ type: 'text', text: text({ ok: false, error: error.message, details: error.errors ?? null }) }], isError: true };
}

const TOOLS = [
  {
    name: 'get_contract',
    description: 'Read the timeline contract: enums, the 25 operations with their parameters, templates and examples. Call this first.',
    inputSchema: { type: 'object', properties: { include_schema: { type: 'boolean', description: 'also return the JSON Schema' } } },
  },
  {
    name: 'list_assets',
    description: 'List library assets (text animations, transitions, sound effects) with their editable parameters.',
    inputSchema: {
      type: 'object',
      properties: {
        category: { type: 'string', enum: ['text-animation', 'transition', 'sfx'] },
        query: { type: 'string', description: 'match id, name, summary or tag' },
      },
    },
  },
  {
    name: 'list_templates',
    description: 'List the project templates available to new_project.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'new_project',
    description: 'Start a project (replaces any loaded project). Omit template to get an empty project with one video track.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        aspect: { type: 'string', enum: ['16:9', '9:16', '1:1', '4:5'] },
        fps: { type: 'number', enum: [24, 25, 30, 50, 60] },
        duration: { type: 'number', description: 'milliseconds, 500-600000' },
        background: { type: 'string', description: '#RRGGBB' },
        template: { type: 'string' },
        audio: { type: 'boolean', description: 'templates only' },
      },
    },
  },
  {
    name: 'apply_operations',
    description:
      'Apply an ordered list of edits atomically. Each operation is {op, ...fields}; see get_contract. If one fails, nothing changes and the failing index is reported.',
    inputSchema: {
      type: 'object',
      required: ['operations'],
      properties: {
        operations: { type: 'array', items: { type: 'object' }, description: 'e.g. [{"op":"addClip","track":"video","media":"shot","at":0,"duration":3000}]' },
        include_project: { type: 'boolean', description: 'return the full project JSON (default false)' },
      },
    },
  },
  {
    name: 'get_project',
    description: 'Return the current project JSON exactly as it would be saved.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'describe_project',
    description: 'Compact summary of the current project: canvas, tracks, clips, looks, keyframes, warnings. Cheaper than the full JSON.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'validate_project',
    description: 'Validate the current project, or a supplied project object, against the contract.',
    inputSchema: { type: 'object', properties: { project: { type: 'object' } } },
  },
  {
    name: 'load_project',
    description: 'Load a project from an object or from a .json path inside the repository.',
    inputSchema: { type: 'object', properties: { project: { type: 'object' }, path: { type: 'string' } } },
  },
  {
    name: 'save_project',
    description: 'Write the current project to a .json path inside the repository.',
    inputSchema: { type: 'object', required: ['path'], properties: { path: { type: 'string' } } },
  },
  {
    name: 'list_examples',
    description: 'List example project files.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'read_example',
    description: 'Read one example project, e.g. "04-effects-lab.json".',
    inputSchema: { type: 'object', required: ['name'], properties: { name: { type: 'string' } } },
  },
  {
    name: 'export_plan',
    description: 'Explain how to turn the saved JSON into a video and which presets exist. Encoding runs in the browser editor.',
    inputSchema: { type: 'object', properties: {} },
  },
];

async function callTool(name, args = {}) {
  switch (name) {
    case 'get_contract': {
      const contract = assistant.contract();
      if (args.include_schema) contract.jsonSchema = assistant.schema();
      return ok(contract);
    }
    case 'list_assets':
      return ok(await assistant.listAssets(args));
    case 'list_templates':
      return ok(assistant.templates());
    case 'new_project': {
      assistant.newProject(args);
      return ok(assistant.describe());
    }
    case 'apply_operations': {
      const operations = typeof args.operations === 'string' ? JSON.parse(args.operations) : args.operations;
      const result = assistant.apply(operations);
      const summary = assistant.describe();
      if (args.include_project) return ok({ ok: true, created: result.created, warnings: result.warnings, summary, project: result.project });
      return ok({ ok: true, created: result.created, warnings: result.warnings, summary });
    }
    case 'get_project':
      return ok(assistant.project());
    case 'describe_project':
      return ok(assistant.describe());
    case 'validate_project':
      return ok(assistant.validate(args.project));
    case 'load_project':
      if (args.project) return ok(assistant.load(args.project));
      if (args.path) return ok(await assistant.loadFile(args.path));
      throw new Error('load_project needs "project" or "path"');
    case 'save_project':
      return ok(await assistant.saveFile(args.path));
    case 'list_examples':
      return ok(await assistant.listExamples());
    case 'read_example':
      return ok(await assistant.readExample(args.name));
    case 'export_plan':
      return ok(assistant.exportPlan());
    default:
      throw new Error(`unknown tool "${name}"`);
  }
}

/* -------------------------------------------------------------------------- */
/* JSON-RPC transport                                                         */
/* -------------------------------------------------------------------------- */

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

async function handle(message) {
  const { id, method, params } = message;
  if (method === 'initialize') {
    return {
      protocolVersion: params?.protocolVersion ?? '2024-11-05',
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'motion-timeline', version: '1.0.0', title: 'Motion timeline editor' },
      instructions:
        'Call get_contract first. Build with new_project then apply_operations. Everything is validated per operation, and every visual feature of the editor is an operation field (crop, flip, grade, mask, key, blend, keyframes, speed, freeze, reverse, captions).',
    };
  }
  if (method === 'tools/list') return { tools: TOOLS };
  if (method === 'tools/call') {
    const name = params?.name;
    if (!name) throw new Error('tools/call needs a tool name');
    try {
      return await callTool(name, params?.arguments ?? {});
    } catch (error) {
      return problem(error);
    }
  }
  if (method === 'ping') return {};
  if (method?.startsWith('notifications/')) return undefined;
  const error = new Error(`method not found: ${method}`);
  error.code = -32601;
  throw error;
}

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  for (;;) {
    const trimmed = buffer.replace(/^\s+/, '');
    if (!trimmed) {
      buffer = '';
      return;
    }
    if (trimmed.startsWith('{')) {
      const newline = trimmed.indexOf('\n');
      if (newline < 0) {
        buffer = trimmed;
        return;
      }
      const line = trimmed.slice(0, newline).trim();
      buffer = trimmed.slice(newline + 1);
      if (line) dispatch(line);
      continue;
    }
    const header = trimmed.match(/^Content-Length:\s*(\d+)\r?\n\r?\n/i);
    if (!header) return;
    const length = Number(header[1]);
    const start = header[0].length;
    if (trimmed.length < start + length) {
      buffer = trimmed;
      return;
    }
    const body = trimmed.slice(start, start + length);
    buffer = trimmed.slice(start + length);
    dispatch(body);
  }
});

async function dispatch(raw) {
  let message;
  try {
    message = JSON.parse(raw);
  } catch {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } });
    return;
  }
  if (message.id === undefined) {
    // notification: run for side effects but never answer
    try {
      await handle(message);
    } catch {
      /* notifications are fire-and-forget */
    }
    return;
  }
  try {
    const result = await handle(message);
    if (result === undefined) return;
    send({ jsonrpc: '2.0', id: message.id, result });
  } catch (error) {
    send({ jsonrpc: '2.0', id: message.id, error: { code: error.code ?? -32603, message: error.message } });
  }
}

