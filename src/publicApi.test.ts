/* @vitest-environment jsdom */
/**
 * The names each published entry point exports, pinned. Adding or removing a
 * public export changes what users can import, so it should be a decision:
 * update the snapshot (`vitest -u`) in the same change and record it in
 * CHANGELOG.md. Removing a name breaks users. Type-only exports leave no
 * runtime trace and are not covered here; the consumer install check
 * type-checks every entry point.
 */
import { describe, expect, it } from 'vitest';

const ENTRY_POINTS = {
  '.': () => import('./index'),
  './layers/l1-physical': () => import('./layers/l1-physical/index'),
  './layers/l2-datalink': () => import('./layers/l2-datalink/index'),
  './layers/l3-network': () => import('./layers/l3-network/index'),
  './layers/l4-transport': () => import('./layers/l4-transport/index'),
  './layers/l7-application': () => import('./layers/l7-application/index'),
  './protocols/tls': () => import('./protocols/tls/index'),
  './protocols/quic': () => import('./protocols/quic/index'),
  './protocols/http2': () => import('./protocols/http2/index'),
  './protocols/http3': () => import('./protocols/http3/index'),
  './locales/ja': () => import('./i18n/locales/ja'),
} as const;

describe('public API', () => {
  it('covers every JavaScript entry point in package.json exports', async () => {
    const { exports } = (await import('../package.json')).default as {
      exports: Record<string, unknown>;
    };
    const published = Object.keys(exports).filter((key) => !/\.(css|json)$/.test(key));
    expect(Object.keys(ENTRY_POINTS).sort()).toEqual(published.sort());
  });

  for (const [entry, load] of Object.entries(ENTRY_POINTS)) {
    it(`exports the same names from ${entry}`, async () => {
      const names = Object.keys(await load()).sort();
      expect(names).toMatchSnapshot();
      // Loading the whole package is slow when the rest of the suite runs alongside.
    }, 30_000);
  }
});
