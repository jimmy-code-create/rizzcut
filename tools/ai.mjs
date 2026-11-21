#!/usr/bin/env node
/**
 * The command-line door to the same operation layer the MCP server uses.
 *
 *   node tools/ai.mjs contract
 *   node tools/ai.mjs assets --category sfx
 *   node tools/ai.mjs new --name "Reel" --aspect 9:16 --duration 9000 --out project.json
 *   node tools/ai.mjs apply examples/05-ai-ops.json --out examples/05-ai-showcase.json
 *   node tools/ai.mjs apply ops.json --project project.json --out project.json --describe
 *   node tools/ai.mjs describe examples/04-effects-lab.json
 *   node tools/ai.mjs validate project.json
 *   node tools/ai.mjs examples
 *   node tools/ai.mjs mcp
 *
 * No dependencies. Exit code 1 on any failure, with the failing operation named.
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { createAssistant } from './ai-core.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) args[key] = true;
      else {
        args[key] = next;
        i += 1;
      }
    } else {
      args._.push(token);
    }
  }
  return args;
}

const [command = 'help', ...rest] = process.argv.slice(2);
const args = parseArgs(rest);
const assistant = await createAssistant(root);
const print = (value) => console.log(typeof value === 'string' ? value : JSON.stringify(value, null, 2));
const readJsonFile = async (file) => JSON.parse(await readFile(path.resolve(root, file), 'utf8'));

async function main() {
  switch (command) {
    case 'contract': {
      const contract = assistant.contract();
      if (args.schema) contract.jsonSchema = assistant.schema();
      print(contract);
      return;
    }
    case 'assets':
      print(await assistant.listAssets({ category: args.category, query: args.query }));
      return;
    case 'templates':
      print(assistant.templates());
      return;
    case 'examples':
      print(await assistant.listExamples());
      return;
    case 'new': {
      assistant.newProject({
        name: args.name ?? 'Untitled project',
        aspect: args.aspect ?? '16:9',
        fps: args.fps ? Number(args.fps) : 30,
        duration: args.duration ? Number(args.duration) : 10000,
        background: args.background,
        template: args.template,
        audio: args.audio === undefined ? true : args.audio !== 'false',
      });
      if (args.out) await assistant.saveFile(args.out);
      print(assistant.describe());
      return;
    }
    case 'apply': {
      const opsFile = args._[0];
      if (!opsFile) throw new Error('usage: node tools/ai.mjs apply <ops.json> [--project in.json] [--out out.json]');
      if (args.project) await assistant.loadFile(args.project);
      else assistant.newProject({ name: 'Untitled project', duration: 10000 });
      const operations = await readJsonFile(opsFile);
      const list = Array.isArray(operations) ? operations : operations.operations;
      if (!Array.isArray(list)) throw new Error(`${opsFile} must be an array of operations, or { "operations": [...] }`);
      const result = assistant.apply(list);
      if (args.out) await assistant.saveFile(args.out);
      const summary = args.describe ? assistant.describe() : null;
      print({
        ok: true,
        applied: list.length,
        created: result.created,
        warnings: result.warnings,
        saved: args.out ?? null,
        summary,
      });
      return;
    }
    case 'describe': {
      if (args._[0]) assistant.load(await readJsonFile(args._[0]), args._[0]);
      print(assistant.describe());
      return;
    }
    case 'validate': {
      const project = args._[0] ? await readJsonFile(args._[0]) : assistant.project();
      print(assistant.validate(project));
      return;
    }
    case 'mcp': {
      await import('./mcp.mjs');
      return;
    }
    default:
      print(`Motion AI tools

  node tools/ai.mjs contract [--schema]
  node tools/ai.mjs assets [--category text-animation|transition|sfx] [--query text]
  node tools/ai.mjs templates
  node tools/ai.mjs new [--name X] [--aspect 16:9] [--fps 30] [--duration 10000] [--template id] [--out project.json]
  node tools/ai.mjs apply <ops.json> [--project in.json] [--out out.json] [--describe]
  node tools/ai.mjs describe [project.json]
  node tools/ai.mjs validate [project.json]
  node tools/ai.mjs examples
  node tools/ai.mjs mcp        # stdio MCP server
`);
  }
}

try {
  await main();
} catch (error) {
  console.error(`error: ${error.message}`);
  process.exitCode = 1;
}
