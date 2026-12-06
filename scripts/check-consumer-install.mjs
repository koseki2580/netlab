#!/usr/bin/env node
/**
 * Installs the packed tarball into an empty project, as a user would, and
 * loads every entry point in `exports` with both `import` and `require`, then
 * runs the CLI. A build can pass every in-repo test and still fail here: a
 * bundled `react/jsx-runtime` once made `import` of the package throw.
 *
 * Run after `npm run build`. Needs network access for the dependencies.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const root = mkdtempSync(join(tmpdir(), 'netlab-consumer-'));
const run = (cmd, args, cwd) =>
  execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

const failures = [];
try {
  const packed = JSON.parse(run('npm', ['pack', '--json', '--pack-destination', root]))[0];
  const tarball = join(root, packed.filename);
  const app = join(root, 'app');
  run('mkdir', ['-p', app]);
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'consumer', private: true }));
  run('npm', ['install', '--no-audit', '--no-fund', tarball, 'react@18', 'react-dom@18'], app);

  const specifiers = Object.keys(pkg.exports).map((key) =>
    key === '.' ? pkg.name : `${pkg.name}${key.slice(1)}`,
  );
  for (const specifier of specifiers) {
    // A stylesheet is for the user's bundler: it must resolve, not run.
    const probes = specifier.endsWith('.css')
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
} finally {
  rmSync(root, { recursive: true, force: true });
}

if (failures.length > 0) {
  console.error('\n  consumer install check failed:');
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('\n  consumer install check passed');
