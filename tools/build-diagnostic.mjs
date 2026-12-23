// Builds the diagnostic shows into diagnostic/: node tools/build-diagnostic.mjs [output folder]
// Each show gets its own folder with its Audio, so either can be copied and opened on its own.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeTones } from './diagnostic/tones.mjs';
import { MAIN_RIG, STAGE, TWO_UNIVERSES } from '../renderer/diagnostic/rig.js';
import { buildDiagnostic, buildUniverses } from '../renderer/diagnostic/show.js';

export const SHOWS = [buildDiagnostic({ fixtures: MAIN_RIG, stage: STAGE }), buildUniverses({ fixtures: TWO_UNIVERSES, stage: STAGE })];

function main() {
  const out = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'diagnostic'));
  for (const show of SHOWS) {
    const dir = path.join(out, show.name);
    mkdirSync(dir, { recursive: true });
    writeTones(path.join(dir, 'Audio'), [...new Set(show.cues.filter((c) => c.type === 'audio').map((c) => c.file.slice(6)))]);
    writeFileSync(path.join(dir, `${show.name}.stageq`), `${JSON.stringify(show, null, 1)}\n`);
    console.log(`${show.name}: ${show.cues.filter((c) => /^\d+$/.test(c.number)).length} numbered cues, ${show.cues.length} rows, ${show.fixtures.length} lights, ${show.live.buttons.length} Live buttons`);
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
