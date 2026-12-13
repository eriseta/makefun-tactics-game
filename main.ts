// Emberfall Tactics — make.fun entry point (Node 22, standard library only).
//
// The playable game lives in game/ as plain static files (index.html plus ES
// modules, canvas art, procedural WebAudio sound, zero network requests).
// This program hands the entry in: it copies game/ and screenshots/ from
// beside this file into the output directory (/output in the grader, or
// MAKEFUN_OUTPUT_DIR locally) and writes dossier.json there using the
// vendored make.fun library, under the scorer's caps. If the dossier builder
// refuses the entry, the refusal is printed and the exit code is 1 so a local
// run shows exactly what to fix before submitting.
//
// Local check:
//   mkdir -p /tmp/out && MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts
// Play locally by serving game/ with any static file server.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const entryDir = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps: at most 4 screenshots of 256 KiB each, at most 993
// entries under game/, at most 48 MiB of game files, paths up to 1000 bytes,
// and a 160 KiB text budget shaping the dossier the judge reads.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyInto(name: string): void {
  const from = join(entryDir, name);
  if (!existsSync(from)) {
    console.error(`missing ${name}/ beside main.ts — nothing to hand in`);
    process.exit(1);
  }
  cpSync(from, join(outputDir, name), { recursive: true });
}

mkdirSync(outputDir, { recursive: true });
copyInto('game');
copyInto('screenshots');

try {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(`Emberfall Tactics: game/ + screenshots/ copied to ${outputDir}, dossier.json written (${dossier.length} bytes).`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`dossier refused: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
