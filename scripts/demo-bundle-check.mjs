#!/usr/bin/env node
/**
 * Fails when the demo site's first load grows back (REQ-563).
 *
 * Reads the built `index.html` of the demo (default `dist-demo`), takes the
 * entry module script and every `modulepreload` it names — the JavaScript a
 * visitor downloads before anything renders — and compares their gzip sizes
 * with the budgets below. Lesson, course and exercise pages load on demand
 * and are not counted.
 *
 *   node scripts/demo-bundle-check.mjs [dist-dir]
 */
import { readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

/** gzip bytes of the entry chunk alone. 32 KB at the split (was 1,190 KB). */
export const ENTRY_GZIP_BUDGET = 64 * 1024;
/** gzip bytes of the entry plus everything it modulepreloads. 187 KB at the split (was 1,361 KB). */
export const INITIAL_GZIP_BUDGET = 240 * 1024;

/** The entry script and the preloaded modules an index.html names, in order, as asset file names. */
export function initialScripts(html) {
  const entry = /<script[^>]*type="module"[^>]*src="([^"]+)"/.exec(html)?.[1];
  if (!entry) throw new Error('no module entry script in index.html');
  const preloads = [...html.matchAll(/<link[^>]*rel="modulepreload"[^>]*href="([^"]+)"/g)].map(
    (match) => match[1],
  );
  return { entry: basename(entry), preloads: preloads.map((href) => basename(href)) };
}

/** Measure a built demo against the budgets. */
export function checkDemoBundle(distDir, budgets = {}) {
  const entryBudget = budgets.entry ?? ENTRY_GZIP_BUDGET;
  const initialBudget = budgets.initial ?? INITIAL_GZIP_BUDGET;
  const { entry, preloads } = initialScripts(readFileSync(join(distDir, 'index.html'), 'utf8'));
  const gzip = (name) => gzipSync(readFileSync(join(distDir, 'assets', name))).length;
  const entryGzip = gzip(entry);
  const initialGzip = entryGzip + preloads.reduce((sum, name) => sum + gzip(name), 0);
  const failures = [];
  if (entryGzip > entryBudget) {
    failures.push(`entry ${entry} is ${entryGzip} B gzip, over its ${entryBudget} B budget`);
  }
  if (initialGzip > initialBudget) {
    failures.push(
      `first-load JavaScript is ${initialGzip} B gzip (${preloads.length + 1} files), over its ${initialBudget} B budget`,
    );
  }
  return { entry, entryGzip, initialGzip, files: preloads.length + 1, failures };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = checkDemoBundle(resolve(process.argv[2] ?? 'dist-demo'));
  console.log(
    `demo first load: entry ${result.entry} ${result.entryGzip} B gzip; ` +
      `${result.files} files ${result.initialGzip} B gzip`,
  );
  for (const failure of result.failures) console.error(failure);
  if (result.failures.length > 0) {
    console.error('A page imported eagerly from demo/main.tsx? Load it with React.lazy instead.');
    process.exit(1);
  }
}
