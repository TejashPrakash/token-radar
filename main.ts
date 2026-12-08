#!/usr/bin/env node
/* Token Radar — entry program */

import { parseSnapshot, SnapshotError, type Snapshot } from './lib/valuation.ts';
import { buildBoard, boardIssue, dataScript, type BoardRow, launchedRows } from './lib/board.ts';
import { buildDossier } from './vendor/makefun-board.ts';
import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync, readdirSync, statSync } from 'fs';
import { join, dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/* Parse CLI arguments */
function parseArgs(): { input: string; output: string } {
  const args = process.argv.slice(2);
  let input = '/input';
  let output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--input' && i + 1 < args.length) {
      input = args[++i];
    } else if (args[i] === '--output' && i + 1 < args.length) {
      output = args[++i];
    }
  }
  return { input, output };
}

/* Locate snapshot.json inside input (file or directory) */
function findSnapshot(inputPath: string): string {
  const resolved = resolve(inputPath);
  if (!existsSync(resolved)) {
    throw new Error(`Input not found: ${resolved}`);
  }
  const stat = statSync(resolved);
  if (stat.isFile()) {
    return resolved;
  }
  const snapPath = join(resolved, 'snapshot.json');
  if (!existsSync(snapPath)) {
    throw new Error(`snapshot.json not found in ${resolved}`);
  }
  return snapPath;
}

/* Copy a directory recursively (Node 22 has cpSync) */
function copyDir(src: string, dest: string): void {
  if (!existsSync(src)) return;
  mkdirSync(dest, { recursive: true });
  cpSync(src, dest, { recursive: true });
}

/* Main */
async function main(): Promise<void> {
  const { input, output } = parseArgs();

  /* Load and parse snapshot */
  let snapshot: Snapshot;
  try {
    const snapPath = findSnapshot(input);
    const text = readFileSync(snapPath, 'utf8');
    snapshot = parseSnapshot(text);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`Error: ${msg}`);
    process.exit(e instanceof SnapshotError ? 1 : 2);
  }

  /* Build board */
  const { rows, stats } = buildBoard(snapshot, { minTvlUsd: 5_000_000, rows: 400 });
  const issue = boardIssue(rows, snapshot);
  if (issue) {
    console.error(`Board validation failed: ${issue}`);
    process.exit(1);
  }

  /* Prepare output directory */
  const outDir = resolve(output);
  mkdirSync(outDir, { recursive: true });

  /* Write board.json */
  const boardJson = {
    asOf: snapshot.as_of,
    source: snapshot.source,
    floorUsd: snapshot.floor_usd,
    model: 'Implied value = TVL × 0.62 × category × growth × age × candidacy (0.12 for launched tokens, bridges, staked products, exchanges, versioned), clamped to [1M, 100T].',
    rows,
    launched: launchedRows(snapshot),
  };
  writeFileSync(join(outDir, 'board.json'), JSON.stringify(boardJson, null, 2) + '\n');

  /* Copy dashboard/ and write data.js */
  const dashboardSrc = join(__dirname, 'dashboard');
  const dashboardDest = join(outDir, 'dashboard');
  copyDir(dashboardSrc, dashboardDest);
  const dataJs = dataScript(rows, snapshot);
  writeFileSync(join(dashboardDest, 'data.js'), dataJs);

  /* Create screenshots/ in output (even if empty in repo) */
  const screenshotsDest = join(outDir, 'screenshots');
  mkdirSync(screenshotsDest, { recursive: true });
  const screenshotsSrc = join(__dirname, 'screenshots');
  if (existsSync(screenshotsSrc)) {
    copyDir(screenshotsSrc, screenshotsDest);
  }

  /* Write dossier.json with exact cap field names from DossierCaps */
  const dossierBytes = buildDossier(outDir, {
    text_max_bytes: 65_536,
    dashboard_max_files: 400,
    dashboard_max_bytes: 4_194_304,
    screenshots: { max: 4, max_bytes: 524_288 },
  });
  writeFileSync(join(outDir, 'dossier.json'), dossierBytes);

  /* Summary line */
  const top = rows[0];
  console.log(`Wrote ${rows.length} rows. Top: ${top.name} ($${top.implied_value_usd.toLocaleString()}) → ${outDir}`);
}

main().catch(e => {
  console.error(`Fatal: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});