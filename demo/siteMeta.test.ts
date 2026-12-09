import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The demo site's page metadata and GitHub Pages files (REQ-556): what a link
 * preview, a browser tab and a deep link without `#` get.
 */

const root = resolve(__dirname, '..');
const read = (path: string) => readFileSync(resolve(root, path), 'utf8');

function metaContent(html: string, attr: 'name' | 'property', key: string): string | undefined {
  const tag = new RegExp(`<meta\\s+${attr}="${key}"\\s+content="([^"]*)"`).exec(html);
  return tag?.[1];
}

describe('TC-3342 index.html describes netlab to browsers and link previews', () => {
  const html = read('index.html');

  it('has a title, description, Open Graph and Twitter tags and a favicon', () => {
    const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '';
    expect(title).toContain('netlab');
    expect(title).toContain('React library');
    expect(metaContent(html, 'name', 'description')).toMatch(/packet/i);
    expect(metaContent(html, 'property', 'og:title')).toContain('netlab');
    expect(metaContent(html, 'property', 'og:description')).toBeTruthy();
    expect(metaContent(html, 'property', 'og:type')).toBe('website');
    expect(metaContent(html, 'property', 'og:url')).toBe('https://koseki2580.github.io/netlab/');
    expect(metaContent(html, 'property', 'og:image')).toBe(
      'https://koseki2580.github.io/netlab/og.png',
    );
    expect(metaContent(html, 'property', 'og:image:width')).toBe('1200');
    expect(metaContent(html, 'property', 'og:image:height')).toBe('630');
    expect(metaContent(html, 'name', 'twitter:card')).toBe('summary_large_image');
    expect(metaContent(html, 'name', 'twitter:image')).toBe(
      'https://koseki2580.github.io/netlab/og.png',
    );
    expect(html).toMatch(/<link\s+rel="icon"\s+type="image\/svg\+xml"\s+href="\/favicon.svg"/);
  });

  it('ships a 1200×630 PNG preview and an SVG favicon', () => {
    const png = readFileSync(resolve(root, 'public/og.png'));
    expect(png.subarray(1, 4).toString('ascii')).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
    expect(read('public/favicon.svg')).toMatch(/^<svg[^>]*xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  });
});

describe('TC-3343 404.html sends a deep link to its hash route', () => {
  const html = read('public/404.html');
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';

  function redirectFrom(pathname: string, search = ''): string | undefined {
    let target: string | undefined;
    const location = {
      pathname,
      search,
      hash: '',
      replace: (url: string) => {
        target = url;
      },
    };
    new Function('location', script)(location);
    return target;
  }

  it('maps /netlab/<path>?<query> to /netlab/?<query>#/<path>', () => {
    expect(redirectFrom('/netlab/routing/ospf-convergence', '?x=1')).toBe(
      '/netlab/?x=1#/routing/ospf-convergence',
    );
    expect(redirectFrom('/netlab/course/')).toBe('/netlab/#/course');
    expect(redirectFrom('/netlab/')).toBe('/netlab/');
  });
});
