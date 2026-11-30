// Ember Isle entry program (Node 22, standard library only). It hands the game
// in: copy this repository's game/ and screenshots/ beside this file into
// /output (or $MAKEFUN_OUTPUT_DIR outside the grader) and write
// /output/dossier.json with the vendored make.fun library, so the sealed
// scorer can check the entry and the judge can read it.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync, readdirSync, lstatSync, openSync, readSync, closeSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps, so a local run refuses exactly what the gate would:
// at most 4 screenshots of 256 KiB, game/ at most 993 entries and 48 MiB,
// every game/ path at most 1000 bytes, and the dossier text at most 160 KiB.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at the first refusal it meets; list every one so a
  // local run shows the whole picture before anything is submitted.
  console.error(refusalReport(out, caps, err));
  process.exitCode = 1;
}

// ---- refusal report: every reason buildDossier would refuse, one line each ----

function refusalReport(dir: string, caps: DossierCaps, err: Error): string {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');

  // game/: plain files and directories only, within the count, size and path caps.
  const gameDir = join(dir, 'game');
  const gameEntries = walkTree(gameDir, 'game/', found);
  if (gameEntries !== null) {
    if (gameEntries.count > caps.game_max_files) {
      found.push(`dossier cap: game/ has ${n(gameEntries.count)} files and directories (max ${n(caps.game_max_files)})`);
    }
    if (gameEntries.bytes > caps.game_max_bytes) {
      found.push(`dossier cap: game/'s files come to ${n(gameEntries.bytes)} bytes (max ${n(caps.game_max_bytes)})`);
    }
    const index = gameEntries.files.find((f) => f.path === 'index.html');
    if (!index) found.push('dossier: game/index.html is missing (the page a browser opens, at game/\'s root)');
    else if (index.bytes > INDEX_HTML_MAX_BYTES) found.push(`dossier cap: game/index.html is ${n(index.bytes)} bytes (max ${n(INDEX_HTML_MAX_BYTES)})`);
    for (const long of gameEntries.longPaths.slice(0, 5)) {
      found.push(`dossier cap: game/${long.path} is a path of ${n(long.bytes)} bytes (max ${n(caps.game_path_max_bytes)})`);
    }
    if (gameEntries.longPaths.length > 5) {
      found.push(`dossier cap: ... and ${n(gameEntries.longPaths.length - 5)} more paths under game/ over ${n(caps.game_path_max_bytes)} bytes`);
    }
  }

  // screenshots/: 1 to 4 PNG or JPEG files, each within its byte cap.
  const shotsDir = join(dir, 'screenshots');
  try {
    const shots = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
    const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
    if (shots.length === 0) found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    if (shots.length > maxShots) found.push(`dossier cap: screenshots/ has ${n(shots.length)} files (max ${n(maxShots)}): ${shots.join(', ')}`);
    const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const path = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
      }
      if (lstatSync(path).size > maxShotBytes) {
        found.push(`dossier cap: screenshots/${name} is ${n(lstatSync(path).size)} bytes (max ${n(maxShotBytes)})`);
      }
      const head = Buffer.alloc(8);
      const fd = openSync(path, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      const isPng = head.equals(pngMagic);
      const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!isPng && !isJpeg) found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG`);
    }
  } catch {
    found.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
  }

  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}

interface TreeWalk {
  count: number;
  bytes: number;
  files: { path: string; bytes: number }[];
  longPaths: { path: string; bytes: number }[];
}

// Walk a directory the way buildDossier walks it: every file, directory and
// link counts as an entry; links and special files are refusals, not files.
function walkTree(root: string, shown: string, found: string[]): TreeWalk | null {
  let count = 0;
  let bytes = 0;
  const files: { path: string; bytes: number }[] = [];
  const longPaths: { path: string; bytes: number }[] = [];
  const stack = [''];
  try {
    while (stack.length > 0) {
      const rel = stack.pop()!;
      const dir = rel === '' ? root : join(root, rel);
      let entries;
      try {
        entries = readdirSync(dir, { withFileTypes: true });
      } catch {
        found.push(`dossier: ${shown}${rel === '' ? '' : rel + '/'} cannot be read`);
        return null;
      }
      for (const e of entries) {
        const path = rel === '' ? e.name : `${rel}/${e.name}`;
        const pathBytes = Buffer.byteLength(path);
        if (pathBytes > GAME_PATH_MAX_BYTES) longPaths.push({ path, bytes: pathBytes });
        count++;
        const st = lstatSync(join(root, path));
        if (st.isDirectory()) stack.push(path);
        else if (st.isFile()) {
          files.push({ path, bytes: st.size });
          bytes += st.size;
        } else {
          found.push(`dossier: ${shown}${path} is a symbolic link or special file (game/ holds plain files and directories only)`);
        }
      }
    }
  } catch {
    found.push(`dossier: ${shown} cannot be read`);
    return null;
  }
  return { count, bytes, files, longPaths };
}
