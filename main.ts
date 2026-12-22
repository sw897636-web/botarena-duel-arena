// BotArena entry program (Node 22, standard library only).
// Copies game/ and screenshots/ beside this file into MAKEFUN_OUTPUT_DIR
// (or /output in the grader sandbox) and writes dossier.json there with
// make.fun's vendored buildDossier, unchanged. The game itself is plain
// static files: game/index.html plus ES modules, no build step, no network.
//
// Local run:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps for this competition: 4 screenshots of at most
// 256 KiB each, dossier text capped so the whole dossier stays in budget.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log('BotArena: wrote game/, screenshots/ and dossier.json (' + Buffer.byteLength(dossier) + ' bytes) to ' + out);
} catch (err) {
  if (err instanceof DossierError) {
    console.error('BotArena: dossier refused: ' + err.message);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
