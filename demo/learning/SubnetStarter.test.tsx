import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { GalleryLocaleProvider } from '../localeContext';
import { SubnetStarter, splitAddress } from './SubnetStarter';

describe('TC-350: the subnet warm-up shows the comparison instead of describing it', () => {
  it('cuts an address where its network part ends', () => {
    expect(splitAddress('10.1.5.7/24')).toEqual({ network: '10.1.5', device: '.7', prefix: '/24' });
    expect(splitAddress('172.16.200.9/16')).toEqual({
      network: '172.16',
      device: '.200.9',
      prefix: '/16',
    });
  });

  it.each([
    [
      'ja',
      '/24 なら、最初の 3 つの数が同じとき、同じネットワークです。',
      '/24（マスク 255.255.255.0）',
    ],
    [
      'en',
      'With /24, two addresses are on the same network when their first three numbers match.',
      '/24 (mask 255.255.255.0)',
    ],
  ] as const)(
    'leads with the plain rule in %s and keeps the mask for the second line',
    (locale, lead, mask) => {
      const html = renderToStaticMarkup(
        <GalleryLocaleProvider locale={locale}>
          <SubnetStarter />
        </GalleryLocaleProvider>,
      );
      const leadAt = html.indexOf(lead);
      expect(leadAt).toBeGreaterThan(-1);
      expect(html.slice(0, leadAt)).toContain('data-testid="lesson-lead"');
      expect(html.indexOf(mask)).toBeGreaterThan(leadAt);
      // TC-3494: ask first, reveal after — before an answer no network part is marked.
      expect(html).toMatch(/<span data-part="network"[^>]*>10\.1\.5<\/span>/);
      expect(html).not.toContain('<strong data-part="network"');
      expect(html).not.toContain('text-decoration:underline');
      expect(html).toMatch(/<span data-part="device"[^>]*>\.99<\/span>/);
      // Nothing is chosen yet.
      expect(html).not.toContain('aria-pressed="true"');
    },
  );
});
