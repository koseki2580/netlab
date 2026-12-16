// REQ-703: the developer docs name only what the package exports, so a sample can be pasted.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
/** Not a developer's how-to: the learner's guide, the protocol notes, and plans kept as history. */
const SKIPPED = /^(user-guide|networking|superpowers)\//;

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

const exported = new Set(
  [
    ...readFileSync(join(root, 'src/index.ts'), 'utf8').matchAll(/export (?:type )?{([^}]*)}/g),
  ].flatMap(([, list]) => namesIn(list!).map((name) => name.split(/\s+as\s+/).pop()!)),
);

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
});
