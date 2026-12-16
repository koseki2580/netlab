#!/usr/bin/env node
// Builds the README quick start's minimal consumer (NetlabProvider + NetlabCanvas, nothing else)
// against the built dist/ with Vite, as an app would, and reports what the page downloads up front
// (the entry chunk and the chunks it imports statically) versus what stays in lazy chunks. React is
// external: it is the app's, not netlab's. Gate: REQ-550 (docs/dev/size-gate.md).
//
//   node scripts/measure-consumer-bundle.mjs [--json] [--top=N] [--entry=dist/netlab.es.js]
//     [--max-eager-gzip-kb=N] [--forbid=marker,marker,...] [--app | --import=Name,Name,...]
//
// --app measures a NetlabApp-only consumer instead (`<NetlabApp topology simulation />`).
// --import measures a consumer that imports those names from the package root and uses nothing else.
// --entry may be an absolute path, e.g. a build made with `vite build --outDir <dir>`; keep a copy of
// package.json next to that dist, or its `sideEffects` are lost and everything counts as eager.
//
// --forbid fails the run when the eager chunks contain one of the markers: string literals that
// survive minification and belong to code a static diagram must not download (a tutorial step id,
// a scenario id, an assessment or sandbox error code, a routing protocol's name).
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';

const args = process.argv.slice(2);
const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.split('=')[1];
const json = args.includes('--json');
const top = Number(option('top') ?? 0);
const maxEagerGzipKb = option('max-eager-gzip-kb')
  ? Number(option('max-eager-gzip-kb'))
  : undefined;
const forbidden = (option('forbid') ?? '').split(',').filter(Boolean);
const app = args.includes('--app');
const names = option('import');
const consumer = names
  ? `Consumer importing ${names} (nothing rendered`
  : app
    ? 'NetlabApp-only consumer (NetlabApp with simulation'
    : 'Minimal consumer (NetlabProvider + NetlabCanvas';

const root = process.cwd();
const cacheDir = join(root, '.cache');
await mkdir(cacheDir, { recursive: true });
const tempDir = await mkdtemp(join(cacheDir, 'netlab-consumer-'));

await writeFile(
  join(tempDir, 'main.jsx'),
  (names
    ? [`import { ${names} } from '@koseki2580/netlab';`, `console.log(${names});`]
    : [
        "import { createRoot } from 'react-dom/client';",
        app
          ? "import { NetlabApp } from '@koseki2580/netlab';"
          : "import { NetlabProvider, NetlabCanvas } from '@koseki2580/netlab';",
        'const topology = {',
        '  nodes: [',
        "    { id: 'a', type: 'client', position: { x: 0, y: 0 }, data: { label: 'A', role: 'client', layerId: 'l7' } },",
        "    { id: 'b', type: 'server', position: { x: 200, y: 0 }, data: { label: 'B', role: 'server', layerId: 'l7' } },",
        '  ],',
        "  edges: [{ id: 'e', source: 'a', target: 'b' }],",
        '  areas: [],',
        '  routeTables: new Map(),',
        '};',
        "createRoot(document.getElementById('root')).render(",
        app
          ? '  <NetlabApp topology={topology} simulation />,'
          : '  <NetlabProvider topology={topology}><NetlabCanvas /></NetlabProvider>,',
        ');',
        '',
      ]
  ).join('\n'),
);

const isReact = (id) => /^react(-dom)?(\/|$)/.test(id);

try {
  const result = await build({
    configFile: false,
    root: tempDir,
    logLevel: 'silent',
    resolve: {
      alias: { '@koseki2580/netlab': resolve(root, option('entry') ?? 'dist/netlab.es.js') },
    },
    esbuild: { jsx: 'automatic' },
    build: {
      write: false,
      minify: true,
      rollupOptions: { input: join(tempDir, 'main.jsx'), external: isReact },
    },
  });
  const output = (Array.isArray(result) ? result[0] : result).output;
  const chunks = new Map(
    output.filter((item) => item.type === 'chunk').map((c) => [c.fileName, c]),
  );
  const entry = [...chunks.values()].find((chunk) => chunk.isEntry);

  const eager = new Set();
  const stack = [entry.fileName];
  while (stack.length > 0) {
    const name = stack.pop();
    if (eager.has(name) || !chunks.has(name)) continue;
    eager.add(name);
    stack.push(...chunks.get(name).imports);
  }

  const measure = (names) =>
    names.reduce(
      (total, name) => {
        const code = Buffer.from(chunks.get(name).code);
        return {
          chunks: total.chunks + 1,
          min: total.min + code.length,
          gzip: total.gzip + gzipSync(code, { level: 9 }).length,
        };
      },
      { chunks: 0, min: 0, gzip: 0 },
    );
  const eagerNames = [...eager];
  const lazyNames = [...chunks.keys()].filter((name) => !eager.has(name));

  // Rendered bytes per dist module.
  const eagerModules = new Map();
  for (const name of eagerNames) {
    for (const [id, info] of Object.entries(chunks.get(name).modules)) {
      if (info.renderedLength === 0) continue;
      eagerModules.set(id, (eagerModules.get(id) ?? 0) + info.renderedLength);
    }
  }
  const eagerCode = eagerNames.map((name) => chunks.get(name).code).join('\n');
  const topEagerModules = [...eagerModules.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, top)
    .map(([id, bytes]) => ({ module: id.replace(`${root}/`, ''), bytes }));
  const presentForbidden = forbidden.filter((marker) => eagerCode.includes(marker));

  const report = {
    eager: measure(eagerNames),
    lazy: measure(lazyNames),
    topEagerModules,
    presentForbidden,
  };

  const kb = (bytes) => `${(bytes / 1000).toFixed(1)} kB`;
  if (json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(
      `${consumer}, Vite build, React external):\n` +
        `  eager: ${report.eager.chunks} chunk(s), ${kb(report.eager.min)} min / ${kb(report.eager.gzip)} gzip\n` +
        `  lazy:  ${report.lazy.chunks} chunk(s), ${kb(report.lazy.min)} min / ${kb(report.lazy.gzip)} gzip`,
    );
    for (const { module, bytes } of topEagerModules)
      console.log(`    ${kb(bytes).padStart(9)}  ${module}`);
  }

  if (presentForbidden.length > 0) {
    console.error(`Eager consumer chunks contain: ${presentForbidden.join(', ')}`);
    process.exitCode = 1;
  }
  if (maxEagerGzipKb !== undefined && report.eager.gzip / 1000 > maxEagerGzipKb) {
    console.error(
      `Eager consumer code is ${kb(report.eager.gzip)} gzip, over the ${maxEagerGzipKb} kB limit`,
    );
    process.exitCode = 1;
  }
} finally {
  await rm(tempDir, { recursive: true, force: true });
}
