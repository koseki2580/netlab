#!/usr/bin/env node
/**
 * Installs the packed tarball into an empty project, as a user would, and
 * loads every entry point in `exports` with both `import` and `require`, then
 * runs the CLI. It then type-checks an import of every entry point under the
 * module settings users run TypeScript with. A build can pass every in-repo
 * test and still fail here: a bundled `react/jsx-runtime` once made `import`
 * of the package throw, and `moduleResolution: node` (which ignores
 * `exports`) once found no types for the subpaths.
 *
 * Then it serves a small Vite React app that sends a packet through
 * `SimulationProvider`, under the Vite dev server and under `vite build` +
 * `vite preview`, and checks in headless Chromium that the simulation worker
 * started and the trace was delivered (REQ-541, TC-3311, TC-3312). Before
 * packing it checks that the build starts no worker from a root-absolute URL
 * (REQ-540, TC-3310): the worker once loaded from `/assets/…`, which a
 * consumer's site does not serve.
 *
 * It also checks what a server-rendering framework needs (REQ-570..572): the
 * package and layer entries start with `'use client'` (TC-3374), `NetlabApp`
 * streams in Node from the installed package (TC-3373), and the CommonJS
 * entries load in either order (TC-3375).
 *
 * Run after `npm run build`. Needs network access for the dependencies.
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { eagerClosure } from './size-gate.mjs';

const repo = fileURLToPath(new URL('..', import.meta.url));
const pkg = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8'));
const versionOf = (name) =>
  JSON.parse(readFileSync(join(repo, 'node_modules', name, 'package.json'), 'utf8')).version;
const typescriptVersion = versionOf('typescript');
const viteVersion = versionOf('vite');

/** [module, moduleResolution, the consumer's package.json "type"] */
const TYPE_SETTINGS = [
  ['NodeNext', 'NodeNext', 'module'],
  ['NodeNext', 'NodeNext', 'commonjs'],
  ['ESNext', 'Bundler', 'module'],
  ['CommonJS', 'Node10', 'commonjs'],
];
const root = mkdtempSync(join(tmpdir(), 'netlab-consumer-'));
const run = (cmd, args, cwd) =>
  execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

const failures = [];

/**
 * TC-3310: no file starts a worker from a root-absolute URL, no worker file is
 * left for a consumer's bundler to find, and the entry does not load the
 * worker's code up front (REQ-540).
 */
function checkWorkerUrls() {
  const files = globSync('dist/**/*.{js,mjs}', { cwd: repo });
  const rootAbsolute = /new URL\(\s*(?:\/\*[^*]*\*\/\s*)?["'`]\//;
  const offenders = files.filter((file) =>
    rootAbsolute.test(readFileSync(join(repo, file), 'utf8')),
  );
  for (const file of offenders) failures.push(`${file} starts a worker from a root-absolute URL`);
  const workerFiles = globSync('dist/assets/*worker*', { cwd: repo });
  for (const file of workerFiles) failures.push(`${file}: a worker file a consumer must find`);
  // An error code only the worker's runtime reports.
  const marker = 'worker/not-seeded';
  const eager = eagerClosure(join(repo, pkg.module)).filter((file) =>
    readFileSync(file, 'utf8').includes(marker),
  );
  for (const file of eager) failures.push(`the entry loads the worker's code up front: ${file}`);
  const holders = files.filter((file) => readFileSync(join(repo, file), 'utf8').includes(marker));
  if (holders.length === 0) failures.push(`no built file holds the worker (marker "${marker}")`);
  if (offenders.length + workerFiles.length + eager.length === 0 && holders.length > 0) {
    console.log(`  ok   worker inlined, loaded on demand (${holders.join(', ')})`);
  }
}

/**
 * TC-3374: the package and layer entries are client modules, so a React Server
 * Component can import them; the protocol and locale entries are not, so a
 * server can call them (REQ-571).
 */
function checkUseClient() {
  const before = failures.length;
  const entries = Object.entries(pkg.exports).filter(([key]) => !/\.(css|json)$/.test(key));
  for (const [key, target] of entries) {
    const client = key === '.' || key.startsWith('./layers/');
    for (const file of [target.import, target.require]) {
      const head = readFileSync(join(repo, file), 'utf8').trimStart();
      const marked = /^(['"])use client\1;?/.test(head);
      if (marked !== client) {
        failures.push(`${file} ${client ? 'does not start' : 'starts'} with 'use client'`);
      }
    }
  }
  if (failures.length === before) {
    console.log(`  ok   'use client' on the package and layer entries only`);
  }
}

/** TC-3373: `NetlabApp` streams in Node from the installed package (REQ-570). */
const SSR_SOURCE = `
import '${pkg.name}/layers/l1-physical';
import '${pkg.name}/layers/l2-datalink';
import '${pkg.name}/layers/l3-network';
import '${pkg.name}/layers/l7-application';
import { createElement } from 'react';
import { renderToPipeableStream } from 'react-dom/server';
import { Writable } from 'node:stream';
import { NetlabApp } from '${pkg.name}';

const topology = {
  nodes: [
    { id: 'client-1', type: 'client', position: { x: 60, y: 120 },
      data: { label: 'Client', role: 'client', layerId: 'l7', ip: '10.0.0.10' } },
    { id: 'server-1', type: 'server', position: { x: 360, y: 120 },
      data: { label: 'Server', role: 'server', layerId: 'l7', ip: '10.0.0.20' } },
  ],
  edges: [{ id: 'e1', source: 'client-1', target: 'server-1' }],
  areas: [],
  routeTables: new Map(),
};

const errors = [];
let html = '';
const sink = new Writable({ write(chunk, _encoding, done) { html += chunk; done(); } });
sink.on('finish', () => {
  if (errors.length > 0) { console.error(errors.join(' | ')); process.exit(1); }
  if (!html.includes('data-testid="netlab-canvas"')) { console.error('no canvas host in the markup'); process.exit(1); }
  console.log(html.length);
});
// onAllReady: every lazy part resolved, as a framework prerendering a page waits for.
const stream = renderToPipeableStream(createElement(NetlabApp, { topology, simulation: true }), {
  onAllReady: () => stream.pipe(sink),
  onShellError: (error) => { console.error(String(error)); process.exit(1); },
  onError: (error) => { errors.push(String(error)); },
});
`;

/** TC-3375: a layer entry and the package load in either order under `require` (REQ-572). */
const REQUIRE_ORDERS = [
  [`${pkg.name}/layers/l1-physical`, pkg.name],
  [pkg.name, `${pkg.name}/layers/l1-physical`],
];

function checkServerUse(app) {
  writeFileSync(join(app, 'ssr.mjs'), SSR_SOURCE);
  try {
    const bytes = run('node', [join(app, 'ssr.mjs')], app).trim();
    console.log(`  ok   NetlabApp streams in Node (${bytes} bytes of markup)`);
  } catch (error) {
    failures.push(`server render: ${String(error.stderr || error.message).split('\n')[0]}`);
    console.log('  FAIL server render');
  }
  for (const order of REQUIRE_ORDERS) {
    const label = `require ${order.join(' then ')}`;
    const code = `${order.map((id) => `require(${JSON.stringify(id)});`).join('')}console.log(typeof require(${JSON.stringify(pkg.name)}).useNetlabUI);`;
    // stderr too: the cycle showed itself as a circular-dependency warning.
    const result = spawnSync('node', ['-e', code], { cwd: app, encoding: 'utf8' });
    try {
      if (result.status !== 0) throw new Error(result.stderr.split('\n')[0] || 'failed');
      if (result.stdout.trim() !== 'function') {
        throw new Error(`useNetlabUI is ${result.stdout.trim()}`);
      }
      if (result.stderr.trim() !== '') throw new Error(result.stderr.trim().split('\n')[0]);
      console.log(`  ok   ${label}`);
    } catch (error) {
      failures.push(`${label}: ${error.message}`);
      console.log(`  FAIL ${label}`);
    }
  }
}

const APP_SOURCE = `
import '${pkg.name}/layers/l1-physical';
import '${pkg.name}/layers/l2-datalink';
import '${pkg.name}/layers/l3-network';
import '${pkg.name}/layers/l7-application';
import '${pkg.name}/netlab.css';
import { createElement as h, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import {
  NetlabCanvas,
  NetlabProvider,
  NetlabThemeScope,
  SimulationProvider,
  useSimulation,
} from '${pkg.name}';

const topology = {
  nodes: [
    { id: 'client-1', type: 'client', position: { x: 60, y: 120 },
      data: { label: 'Client', role: 'client', layerId: 'l7', ip: '10.0.0.10', mac: '02:00:00:00:00:10' } },
    { id: 'server-1', type: 'server', position: { x: 360, y: 120 },
      data: { label: 'Server', role: 'server', layerId: 'l7', ip: '10.0.0.20', mac: '02:00:00:00:00:20' } },
  ],
  edges: [{ id: 'e1', source: 'client-1', target: 'server-1' }],
  areas: [],
  routeTables: new Map(),
};

const packet = () => ({
  id: 'probe-' + Date.now(),
  srcNodeId: 'client-1',
  dstNodeId: 'server-1',
  currentDeviceId: 'client-1',
  ingressPortId: '',
  path: [],
  timestamp: Date.now(),
  frame: {
    layer: 'L2', srcMac: '02:00:00:00:00:10', dstMac: '02:00:00:00:00:20', etherType: 0x0800,
    payload: {
      layer: 'L3', srcIp: '10.0.0.10', dstIp: '10.0.0.20', ttl: 64, protocol: 6,
      payload: {
        layer: 'L4', srcPort: 12345, dstPort: 80, seq: 0, ack: 0,
        flags: { syn: true, ack: false, fin: false, rst: false, psh: false, urg: false },
        payload: { layer: 'raw', data: '' },
      },
    },
  },
});

function Probe() {
  const { sendPacket, state } = useSimulation();
  useEffect(() => {
    window.__probeSend = () => sendPacket(packet()).then(() => 'sent', (e) => 'failed: ' + e.message);
  }, [sendPacket]);
  useEffect(() => {
    window.__probeTraces = state.traces.map((trace) => trace.status);
  }, [state.traces]);
  return null;
}

createRoot(document.getElementById('root')).render(
  h(NetlabThemeScope, null,
    h('div', { style: { position: 'relative', width: 640, height: 320 } },
      h(NetlabProvider, { topology },
        h(SimulationProvider, null, h(NetlabCanvas), h(Probe))))),
);
`;

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Starts a Vite server in `dir`; resolves with its URL and a stop function. */
async function serve(dir, args, port) {
  const child = spawn(
    join(dir, 'node_modules', '.bin', 'vite'),
    [...args, '--port', String(port), '--strictPort'],
    {
      cwd: dir,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  child.stderr.on('data', (chunk) => (output += chunk));
  const url = `http://localhost:${port}/`;
  for (let i = 0; i < 120; i += 1) {
    if (child.exitCode !== null) throw new Error(`vite ${args.join(' ')} exited: ${output}`);
    try {
      if ((await fetch(url)).ok) return { url, stop: () => child.kill() };
    } catch {
      // not listening yet
    }
    await sleep(250);
  }
  child.kill();
  throw new Error(`vite ${args.join(' ')} did not start: ${output}`);
}

/** TC-3311 / TC-3312: a packet sent in the browser comes back as a delivered trace, from the worker. */
async function sendInBrowser(browser, url, label) {
  const page = await browser.newPage();
  const messages = [];
  let workers = 0;
  page.on('worker', () => (workers += 1));
  page.on('console', (message) => {
    if (message.text().includes('[netlab]') && ['error', 'warning'].includes(message.type())) {
      messages.push(`${message.type()}: ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => messages.push(`pageerror: ${error.message}`));
  try {
    await page.goto(url);
    await page.waitForFunction(() => typeof window.__probeSend === 'function', null, {
      timeout: 30000,
    });
    const sent = await page.evaluate(() => window.__probeSend());
    if (sent !== 'sent') throw new Error(`sendPacket: ${sent}`);
    await page.waitForFunction(() => (window.__probeTraces ?? []).includes('delivered'), null, {
      timeout: 15000,
    });
    if (workers === 0) throw new Error('the trace was computed without a worker');
    if (messages.length > 0) throw new Error(messages.join(' | '));
    console.log(`  ok   ${label}: the worker delivered the packet`);
  } catch (error) {
    const extra = messages.length > 0 ? ` [${messages.join(' | ')}]` : '';
    failures.push(`${label}: ${String(error.message ?? error).split('\n')[0]}${extra}`);
    console.log(`  FAIL ${label}`);
  } finally {
    await page.close();
  }
}

async function checkViteApp(tarball) {
  const web = join(root, 'web');
  mkdirSync(join(web, 'src'), { recursive: true });
  writeFileSync(
    join(web, 'package.json'),
    JSON.stringify({ name: 'consumer-web', private: true, type: 'module' }),
  );
  run(
    'npm',
    [
      'install',
      '--no-audit',
      '--no-fund',
      tarball,
      'react@18',
      'react-dom@18',
      `vite@${viteVersion}`,
    ],
    web,
  );
  writeFileSync(
    join(web, 'index.html'),
    '<!doctype html><html><body><div id="root"></div><script type="module" src="/src/main.js"></script></body></html>',
  );
  writeFileSync(join(web, 'src', 'main.js'), APP_SOURCE);
  const browser = await chromium.launch();
  try {
    const dev = await serve(web, [], 4791);
    try {
      await sendInBrowser(browser, dev.url, 'vite dev');
    } finally {
      dev.stop();
    }
    run(join(web, 'node_modules', '.bin', 'vite'), ['build'], web);
    const preview = await serve(web, ['preview'], 4792);
    try {
      await sendInBrowser(browser, preview.url, 'vite build + preview');
    } finally {
      preview.stop();
    }
  } finally {
    await browser.close();
  }
}

try {
  checkWorkerUrls();
  checkUseClient();
  const packed = JSON.parse(run('npm', ['pack', '--json', '--pack-destination', root]))[0];
  const tarball = join(root, packed.filename);
  const app = join(root, 'app');
  run('mkdir', ['-p', app]);
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'consumer', private: true }));
  run(
    'npm',
    [
      'install',
      '--no-audit',
      '--no-fund',
      tarball,
      'react@18',
      'react-dom@18',
      '@types/react@18',
      '@types/react-dom@18',
      `typescript@${typescriptVersion}`,
    ],
    app,
  );

  const specifiers = Object.keys(pkg.exports).map((key) =>
    key === '.' ? pkg.name : `${pkg.name}${key.slice(1)}`,
  );
  for (const specifier of specifiers) {
    // A stylesheet or JSON file is read by tools: it must resolve, not run.
    const probes = /\.(css|json)$/.test(specifier)
      ? [['resolve', `require.resolve(${JSON.stringify(specifier)})`]]
      : [
          ['import', `await import(${JSON.stringify(specifier)})`],
          ['require', `require(${JSON.stringify(specifier)})`],
        ];
    for (const [mode, code] of probes) {
      const file = join(app, mode === 'import' ? 'probe.mjs' : 'probe.cjs');
      writeFileSync(file, `${code};\n`);
      try {
        run('node', [file], app);
        console.log(`  ok   ${mode} ${specifier}`);
      } catch (error) {
        const reason = String(error.stderr || error.message)
          .split('\n')
          .find((line) => /Error/.test(line));
        failures.push(`${mode} ${specifier}: ${reason ?? 'failed'}`);
        console.log(`  FAIL ${mode} ${specifier}`);
      }
    }
  }

  const typed = specifiers.filter((specifier) => !/\.(css|json)$/.test(specifier));
  writeFileSync(
    join(app, 'probe.ts'),
    typed
      .map((specifier, i) => `import * as entry${i} from ${JSON.stringify(specifier)};`)
      .concat(`export const entries = [${typed.map((_, i) => `entry${i}`).join(', ')}];`)
      .join('\n'),
  );
  // The README's code samples, type-checked as a user would paste them. A
  // sample that leaves something out (`// ...`) is skipped.
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const samples = [...readme.matchAll(/```tsx?\n([\s\S]*?)```/g)]
    .map((match) => match[1])
    .filter((code) => !code.includes('// ...'));
  const sampleFiles = samples.map((code, i) => {
    const file = `readme-${i}.tsx`;
    writeFileSync(join(app, file), `${code}\nexport {};\n`);
    return file;
  });

  for (const [module, moduleResolution, type] of TYPE_SETTINGS) {
    // The samples once each, under the settings of a current ESM app.
    const withSamples = moduleResolution === 'NodeNext' && type === 'module';
    writeFileSync(
      join(app, 'package.json'),
      JSON.stringify({ name: 'consumer', private: true, type }),
    );
    writeFileSync(
      join(app, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          strict: true,
          module,
          moduleResolution,
          target: 'ES2022',
          jsx: 'react-jsx',
          noEmit: true,
          skipLibCheck: false,
          esModuleInterop: true,
        },
        files: ['probe.ts', ...(withSamples ? sampleFiles : [])],
      }),
    );
    const label = `types ${moduleResolution} (type: ${type})${withSamples ? ` + ${sampleFiles.length} README samples` : ''}`;
    try {
      run(join(app, 'node_modules', '.bin', 'tsc'), ['-p', '.'], app);
      console.log(`  ok   ${label}`);
    } catch (error) {
      const errors = String(error.stdout || error.message)
        .split('\n')
        .filter((line) => line.includes('error TS'));
      failures.push(`${label}: ${errors.slice(0, 3).join(' | ') || 'tsc failed'}`);
      console.log(`  FAIL ${label}`);
    }
  }

  checkServerUse(app);

  for (const bin of Object.keys(pkg.bin ?? {})) {
    try {
      // Through the `.bin` link, as npx and npm scripts run it.
      const version = run(join(app, 'node_modules', '.bin', bin), ['--version'], app).trim();
      if (version !== pkg.version) {
        failures.push(`${bin} --version printed "${version}", expected "${pkg.version}"`);
      } else {
        console.log(`  ok   ${bin} --version → ${version}`);
      }
    } catch (error) {
      failures.push(`${bin} --version: ${String(error.stderr || error.message).split('\n')[0]}`);
    }
  }

  await checkViteApp(tarball);
} finally {
  rmSync(root, { recursive: true, force: true });
}

if (failures.length > 0) {
  console.error('\n  consumer install check failed:');
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('\n  consumer install check passed');
