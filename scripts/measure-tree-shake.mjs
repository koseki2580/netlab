#!/usr/bin/env node
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const bannedMarkers = ['BgpProtocol', 'TlsOrchestrator', 'VxlanEncap'];
const cacheDir = join(process.cwd(), '.cache');
await mkdir(cacheDir, { recursive: true });
const tempDir = await mkdtemp(join(cacheDir, 'netlab-tree-shake-'));
const entryPath = join(tempDir, 'consumer.mjs');
const bundlePath = join(tempDir, 'bundle.mjs');

await writeFile(
  entryPath,
  [
    "import { NetlabProvider, layerRegistry } from '@koseki2580/netlab';",
    'console.log(Boolean(NetlabProvider), layerRegistry.list().length);',
    '',
  ].join('\n'),
);

try {
  const result = await build({
    entryPoints: [entryPath],
    outfile: bundlePath,
    bundle: true,
    format: 'esm',
    platform: 'browser',
    treeShaking: true,
    minify: false,
    metafile: true,
    external: ['react', 'react-dom', '@maxgraph/core', 'zustand'],
    logLevel: 'silent',
  });

  // Only what the root import loads eagerly counts: a module reached through
  // `import()` is a lazy chunk in a code-splitting app (e.g. the wire tiers,
  // REQ-312), even though this single-file bundle inlines it.
  const inputs = result.metafile.inputs;
  const eager = new Set();
  const stack = [Object.keys(inputs).find((path) => path.endsWith('consumer.mjs'))];
  while (stack.length > 0) {
    const path = stack.pop();
    if (path === undefined || eager.has(path) || !(path in inputs)) continue;
    eager.add(path);
    for (const edge of inputs[path].imports) {
      if (edge.kind === 'import-statement' || edge.kind === 'require-call') stack.push(edge.path);
    }
  }
  const eagerSource = (await Promise.all([...eager].map((path) => readFile(path, 'utf8')))).join(
    '\n',
  );
  const presentMarkers = bannedMarkers.filter((marker) => eagerSource.includes(marker));

  if (presentMarkers.length > 0) {
    console.error(
      `Root import bundle includes layer/protocol markers: ${presentMarkers.join(', ')}`,
    );
    process.exitCode = 1;
  } else {
    console.log('Root import bundle excludes layer/protocol markers.');
  }
} finally {
  await rm(tempDir, { recursive: true, force: true });
}

// A static diagram (NetlabProvider + NetlabCanvas) built by a Vite app against dist/ must not
// download the tutorials, scenarios, assessments or sandbox up front (REQ-550, TC-3330, TC-3331).
// Limit: measured 55.6 kB gzip (2026-12-08) + ~10 %.
try {
  execFileSync(
    process.execPath,
    [
      'scripts/measure-consumer-bundle.mjs',
      '--max-eager-gzip-kb=62',
      '--forbid=observe-arp-request,basic-arp,assessment/missing-provider,sandbox:edit-applied',
    ],
    { stdio: 'inherit' },
  );
} catch {
  process.exitCode = 1;
}

// An app that renders only NetlabApp with `simulation` must not download the sandbox panel or the
// before/after view up front (REQ-579, TC-3389). Limit: measured 147.2 kB gzip (2026-12-11; 157.8 kB
// before the sandbox components loaded on first render) + ~10 %.
try {
  execFileSync(
    process.execPath,
    [
      'scripts/measure-consumer-bundle.mjs',
      '--app',
      '--max-eager-gzip-kb=162',
      '--forbid=sandbox-panel-header,before-after-view',
    ],
    { stdio: 'inherit' },
  );
} catch {
  process.exitCode = 1;
}
