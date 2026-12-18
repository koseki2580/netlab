// REQ-703, REQ-767: the developer docs and protocol notes name only what the package exports, so a
// sample can be pasted.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
/** Not a developer's how-to: the learner's guide, and plans kept as history. */
const SKIPPED = /^(user-guide|superpowers)\//;

const pages = [
  'README.md',
  ...readdirSync(join(root, 'docs'), { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.md') && !SKIPPED.test(file))
    .map((file) => join('docs', file)),
];

/** Names in an `import {…}` or `export {…}` list, without `type` and ` as …`. */
const namesIn = (list: string) =>
  list
    .replace(/\/\/.*$/gm, '')
    .split(',')
    .map((name) => name.trim().replace(/^type\s+/, ''))
    .filter((name) => /^\w/.test(name));

/** Names an entry file exports with `export {…}` lists (the entries use no `export *`). */
const exportsOf = (entry: string) =>
  new Set(
    [...readFileSync(join(root, entry), 'utf8').matchAll(/export (?:type )?{([^}]*)}/g)].flatMap(
      ([, list]) => namesIn(list!).map((name) => name.split(/\s+as\s+/).pop()!),
    ),
  );

const exported = exportsOf('src/index.ts');

describe('developer docs', () => {
  it('TC-3666: every name a sample imports from the package root is exported', () => {
    const unknown = pages.flatMap((page) =>
      [
        ...readFileSync(join(root, page), 'utf8').matchAll(
          /^import (?:type )?{([^}]*)} from '@koseki2580\/netlab'/gm,
        ),
      ].flatMap(([, list]) =>
        namesIn(list!)
          .map((name) => name.split(/\s+as\s+/)[0]!)
          .filter((name) => !exported.has(name))
          .map((name) => `${page}: ${name}`),
      ),
    );
    expect(unknown).toEqual([]);
  });

  it('TC-3667: no sample imports from a path an installed package does not have', () => {
    const wrong = pages.flatMap((page) =>
      [...readFileSync(join(root, page), 'utf8').matchAll(/from '(netlab(?:\/[^']*)?)'/g)].map(
        ([, path]) => `${page}: ${path}`,
      ),
    );
    expect(wrong).toEqual([]);
  });

  it('TC-3810: every name a sample imports from a package subpath is exported by that entry', () => {
    const unknown = pages.flatMap((page) =>
      [
        ...readFileSync(join(root, page), 'utf8').matchAll(
          /^import (?:type )?{([^}]*)} from '@koseki2580\/netlab\/([^']+)'/gm,
        ),
      ].flatMap(([, list, subpath]) => {
        const entry = `src/${subpath}/index.ts`;
        if (!existsSync(join(root, entry))) return [`${page}: ${subpath}`];
        const names = exportsOf(entry);
        return namesIn(list!)
          .map((name) => name.split(/\s+as\s+/)[0]!)
          .filter((name) => !names.has(name))
          .map((name) => `${page}: ${subpath} ${name}`);
      }),
    );
    expect(unknown).toEqual([]);
  });
});
