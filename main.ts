// Ember Banner — entry point for the make.fun dossier.
// The playable game lives in game/ as plain static files (canvas, no libraries,
// no network). This program copies game/ and screenshots/ into the output
// directory and writes dossier.json with the vendored make.fun library so the
// judge sees exactly the sources and screenshots that ship here.
//
// Local check:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play locally: node serve.ts   then open the printed localhost address.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const destination = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(destination, { recursive: true });
cpSync(join(root, 'game'), join(destination, 'game'), { recursive: true });

const shotsHere = join(root, 'screenshots');
const shotsOut = join(destination, 'screenshots');
mkdirSync(shotsOut, { recursive: true });
if (existsSync(shotsHere)) {
  cpSync(shotsHere, shotsOut, { recursive: true });
}

// Caps mirror the competition gate: at most four screenshots of 256 KiB each,
// a bounded game tree, and a dossier text budget for the source outline.
const gateCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(destination, gateCaps);
  writeFileSync(join(destination, 'dossier.json'), dossier);
  console.log(`dossier.json written (${dossier.length} bytes) to ${destination}`);
} catch (error) {
  console.error(`dossier refused: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
