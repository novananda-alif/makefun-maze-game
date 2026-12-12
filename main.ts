// Gloaming Maze entrypoint: hand the game, its screenshots and a dossier to
// the grader. Node 22 standard library only; nothing is installed and no
// network is touched, so two runs leave byte-identical output behind.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// The dossier caps this bounty publishes: a 1.5 MiB dossier, at most four
// screenshots of at most 256 KiB each.
const CAPS = {
  text_max_bytes: 1572864,
  screenshots: { max: 4, max_bytes: 262144 },
};

function copyTree(name: string): void {
  const from = join(here, name);
  if (!existsSync(from)) throw new Error(`missing ${name}/ beside main.ts`);
  cpSync(from, join(outDir, name), { recursive: true });
}

function main(): void {
  mkdirSync(outDir, { recursive: true });
  copyTree('game');
  copyTree('screenshots');
  // buildDossier reads game/ and screenshots/ under the entry root and
  // returns the dossier bytes; write them exactly as returned.
  const dossier = buildDossier(here, CAPS);
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.log(`gloaming-maze: game, screenshots and dossier.json (${dossier.length} bytes) written to ${outDir}`);
}

main();
