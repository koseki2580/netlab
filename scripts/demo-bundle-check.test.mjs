import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkDemoBundle, initialScripts } from './demo-bundle-check.mjs';

function builtDemo(assets) {
  const root = mkdtempSync(join(tmpdir(), 'demo-bundle-'));
  mkdirSync(join(root, 'assets'));
  for (const [name, text] of Object.entries(assets))
    writeFileSync(join(root, 'assets', name), text);
  writeFileSync(
    join(root, 'index.html'),
    `<html><head>
      <script type="module" crossorigin src="/netlab/assets/index-abc.js"></script>
      <link rel="modulepreload" crossorigin href="/netlab/assets/react-dom-def.js">
    </head><body><div id="root"></div></body></html>`,
  );
  return root;
}

// Random text barely compresses, so its gzip size stays near its length.
const noise = (bytes) => randomBytes(bytes).toString('base64').slice(0, bytes);

describe('the demo first-load gate (TC-3357)', () => {
  it('counts the entry and every module it preloads, not chunks loaded later', () => {
    const root = builtDemo({
      'index-abc.js': noise(2_000),
      'react-dom-def.js': noise(3_000),
      'LessonDemo-xyz.js': noise(50_000),
    });
    const result = checkDemoBundle(root, { entry: 10_000, initial: 10_000 });
    expect(result.files).toBe(2);
    expect(result.failures).toEqual([]);
  });

  it('fails when the entry or the first load grows past its budget', () => {
    const root = builtDemo({ 'index-abc.js': noise(20_000), 'react-dom-def.js': noise(3_000) });
    const result = checkDemoBundle(root, { entry: 10_000, initial: 15_000 });
    expect(result.failures).toHaveLength(2);
    expect(result.failures[0]).toMatch(/entry index-abc\.js/);
    expect(result.failures[1]).toMatch(/first-load JavaScript/);
  });

  it('reads the entry and preloads out of a built index.html', () => {
    expect(
      initialScripts(
        '<script type="module" src="/a/assets/index-1.js"></script><link rel="modulepreload" href="/a/assets/x-2.js">',
      ),
    ).toEqual({ entry: 'index-1.js', preloads: ['x-2.js'] });
  });
});
