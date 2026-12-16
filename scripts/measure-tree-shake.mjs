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

// What apps built as the README shows download up front (docs/dev/size-gate.md). `--entry=<path>`
// measures another build's package entry, e.g. one made with `vite build --outDir <dir>`.
const entry = process.argv.slice(2).filter((arg) => arg.startsWith('--entry='));
const LEARNING_AND_SANDBOX =
  '--forbid=observe-arp-request,basic-arp,assessment/missing-provider,sandbox:edit-applied,' +
  'sandbox-panel-header,before-after-view';
const CONSUMERS = [
  // A static diagram, NetlabProvider + NetlabCanvas (REQ-550, TC-3330, TC-3331): 55.6 kB gzip
  // measured 2026-12-08, + ~10 %.
  ['--max-eager-gzip-kb=62'],
  // NetlabApp with `simulation` (REQ-579, REQ-700, TC-3389, TC-3660): 120.9 kB gzip measured
  // 2026-12-13 (150.8 kB while its code was in the package entry), + ~10 %.
  ['--app', '--max-eager-gzip-kb=133'],
  // The README's own layout that sends a ping and logs packets (TC-3661): 118.6 kB, + ~10 %.
  [
    '--import=NetlabProvider,NetlabCanvas,SimulationProvider,SimulationControls,useSimulation,buildPing,useNetlabHooks',
    '--max-eager-gzip-kb=131',
  ],
  // The topology editor, whose own code loads on first render (TC-3662): 22.8 kB, + ~10 %.
  ['--import=TopologyEditor', '--max-eager-gzip-kb=25'],
];
for (const consumer of CONSUMERS) {
  try {
    execFileSync(
      process.execPath,
      ['scripts/measure-consumer-bundle.mjs', ...consumer, ...entry, LEARNING_AND_SANDBOX],
      { stdio: 'inherit' },
    );
  } catch {
    process.exitCode = 1;
  }
}
