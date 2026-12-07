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
 * Run after `npm run build`. Needs network access for the dependencies.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const typescriptVersion = JSON.parse(
  readFileSync(new URL('../node_modules/typescript/package.json', import.meta.url), 'utf8'),
).version;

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
try {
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
