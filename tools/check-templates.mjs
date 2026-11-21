import { readFileSync } from 'node:fs';
import { buildProject, TEMPLATES } from '../js/project/templates.js';
import { catalogFromAssets, validateProject } from '../js/timeline/validate.js';

const base = new URL('../assets/library/', import.meta.url);
const index = JSON.parse(readFileSync(new URL('index.json', base), 'utf8'));
const assets = index.assets.map((entry) => JSON.parse(readFileSync(new URL(entry.file, base), 'utf8')));
const catalog = catalogFromAssets(assets);

let checked = 0;
let failed = 0;

for (const template of TEMPLATES) {
  for (const aspect of ['16:9', '9:16', '1:1', '4:5']) {
    for (const fps of [24, 25, 30, 50, 60]) {
      for (const duration of [500, 1000, 2000, 3000, 5000, 8000, 10000, 15000, 20000]) {
        for (const audio of [true, false]) {
          const project = buildProject({
            name: 'Template check',
            template: template.id,
            aspect,
            fps,
            duration,
            background: '#07070B',
            audio,
          });
          const result = validateProject(project, catalog);
          checked += 1;
          if (!result.ok) {
            failed += 1;
            console.error(`FAIL ${template.id} ${aspect} ${fps}fps ${duration}ms audio=${audio}`);
            for (const error of result.errors.slice(0, 4)) console.error(`  ${error.path}: ${error.message}`);
          }
        }
      }
    }
  }
}

console.log(failed ? `${failed} of ${checked} combinations invalid` : `All ${checked} template combinations valid`);
process.exit(failed ? 1 : 0);
