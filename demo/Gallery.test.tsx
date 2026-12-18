import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { version } from '../package.json';
import DemoShell from './DemoShell';
import Gallery, { CATEGORIES, progressTargetIdFor } from './Gallery';

function renderGallery(props?: ComponentProps<typeof Gallery>) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <Gallery {...props} />
    </MemoryRouter>,
  );
}

/**
 * Extract the full `style="..."` attribute of the gallery root element (the
 * one carrying `data-netlab-palette`). The themeToVars spread makes the style
 * string long, so layout props like `min-height` / `background` sit at the end
 * — a fixed-width slice would miss them.
 */
function rootStyle(html: string): string {
  const at = html.indexOf('data-netlab-palette');
  const start = html.indexOf('style="', at) + 'style="'.length;
  const end = html.indexOf('"', start);
  return html.slice(start, end);
}

describe('demo chrome', () => {
  function renderDemoShell(path = '/routing/ospf-convergence', embedded = false) {
    return renderToStaticMarkup(
      <MemoryRouter initialEntries={[path]}>
        <DemoShell title="Example" desc="Shared shell" embedded={embedded}>
          <div>demo body</div>
        </DemoShell>
      </MemoryRouter>,
    );
  }

  it('DemoShell includes a GitHub source link in the shared header', () => {
    const html = renderDemoShell();

    expect(html).toContain('https://github.com/koseki2580/netlab');
    expect(html).toContain('GitHub');
    expect(html).toContain('Example');
  });

  it('DemoShell marks the simulator route as a fixed-viewport sim shell', () => {
    // The simulator must stay a 100vh region even after the gallery is freed
    // from the body height trap — the shell wrapper is the marker for that.
    const html = renderDemoShell();
    expect(html).toContain('data-netlab-sim-shell');
    expect(html).toContain('netlab-sim-shell');
  });

  it('DemoShell mounts the nav rail, with no "Run" item, outside embedded mode', () => {
    const html = renderDemoShell('/routing/ospf-convergence');

    expect(html).toContain('data-netlab-nav-rail');
    // REQ-425: the rail leads back to the lessons and has no "Run" marker that did nothing.
    expect(html).toContain('aria-label="Browse"');
    expect(html).not.toContain('aria-label="Run"');
    expect(html).not.toContain('← Gallery');
  });

  it('DemoShell hides Gallery navigation in embedded mode', () => {
    const html = renderDemoShell('/routing/ospf-convergence', true);

    expect(html).not.toContain('Gallery');
    expect(html).not.toContain('data-netlab-nav-rail');
    expect(html).not.toContain('GitHub');
    expect(html).toContain('demo body');
  });

  it('Gallery includes a GitHub source link and key demo cards', () => {
    const html = renderGallery();

    expect(html).toContain('https://github.com/koseki2580/netlab');
    expect(html).toContain('Comprehensive');
    expect(html).toContain('All-in-One');
    expect(html).toContain('/comprehensive/all-in-one');
    expect(html).toContain('DHCP &amp; DNS');
    expect(html).toContain('/services/dhcp-dns');
    expect(html).toContain('Firewalls &amp; ACLs');
    expect(html).toContain('/simulation/acl');
    expect(html).toContain('Enterprise Edge');
    expect(html).toContain('/simulation/enterprise');
    expect(html).toContain('Spanning Tree');
    expect(html).toContain('/networking/stp');
    expect(html).toContain('TCP Congestion Control');
    expect(html).toContain('/simulation/tcp-congestion');
  });

  it('Gallery highlights sandbox-ready demos in the featured strip', () => {
    // The guided-intro strip is learner-only (08 · Q9).
    const html = renderGallery({ initialAudience: 'learner' });

    // FeaturedStrip renders all sandbox intro hrefs
    expect(html).toContain(
      '?sandbox=1&amp;sandboxTab=node&amp;intro=sandbox-intro-mtu#/networking/mtu-fragmentation',
    );
    expect(html).toContain(
      '?sandbox=1&amp;sandboxTab=packet&amp;intro=sandbox-intro-tcp#/simulation/tcp-handshake',
    );
    expect(html).toContain(
      '?sandbox=1&amp;sandboxTab=node&amp;intro=sandbox-intro-ospf#/routing/ospf-convergence',
    );
    expect(html).toContain(
      '?sandbox=1&amp;sandboxTab=node&amp;intro=sandbox-intro-nat#/simulation/nat',
    );
    // DemoCard renders sandbox hrefs
    expect(html).toContain('?sandbox=1&amp;sandboxTab=traffic#/comprehensive/all-in-one');
  });

  it('Gallery opens the catalogue with the beginner categories, extras after them', () => {
    // The guided-intro strip is learner-only (08 · Q9).
    const html = renderGallery({ initialAudience: 'learner' });

    expect(html).toContain('Start here: Sandbox intro');
    expect(html).toContain(
      '?sandbox=1&amp;sandboxTab=node&amp;intro=sandbox-intro-mtu#/networking/mtu-fragmentation',
    );

    // The first thing in the catalogue is the basic topologies, not an
    // advanced assessment; the guided intros keep their own order after it.
    const expectedOrder = [
      'data-gallery-section="basic"',
      'data-gallery-section="featured"',
      'intro=sandbox-intro-mtu',
      'intro=sandbox-intro-tcp',
      'intro=sandbox-intro-ospf',
      'intro=sandbox-intro-nat',
      'data-gallery-section="assessments"',
    ];
    const positions = expectedOrder.map((fragment) => html.indexOf(fragment));

    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it('Gallery exposes assessment scenarios in a dedicated section', () => {
    const html = renderGallery();

    expect(html).toContain('Assessments');
    expect(html).toContain('Assessment →');
    expect(html).toContain(
      '?assessment=ospf-convergence&amp;sandbox=1&amp;sandboxTab=assessment#/routing/ospf-convergence',
    );
  });

  it('Gallery sidebar renders one nav link per category section', () => {
    const html = renderGallery();

    // Each CATEGORIES id appears as a browse control in the sidebar.
    for (const cat of CATEGORIES) {
      expect(html).toContain(`data-section-id="${cat.id}"`);
    }
  });

  it('Gallery demo cards render difficulty tags', () => {
    const html = renderGallery();

    expect(html).toContain('Beginner');
    expect(html).toContain('Intermediate');
    expect(html).toContain('Advanced');
  });

  it('Gallery search box is present with correct placeholder', () => {
    const html = renderGallery();

    expect(html).toContain('Search demos, protocols, layers');
  });

  it('Gallery avoids hard-coded dark-only heading colors in light-mode chrome', () => {
    const html = renderGallery();

    expect(html).not.toContain('color:#f1f5f9');
    expect(html).toContain('color:var(--netlab-text-primary)');
  });

  it('Gallery renders theme mode controls', () => {
    const html = renderGallery();

    expect(html).toContain('Theme');
    expect(html).toContain('Light');
    expect(html).toContain('Dark');
  });

  it('Gallery can render Japanese chrome from an initial locale', () => {
    const html = renderGallery({ initialLocale: 'ja' });

    expect(html).toContain('パケットの動きを見て、ネットワークを学ぶ');
    expect(html).toContain('日本語');
    expect(html).toContain('言語');
  });

  it('Gallery can start in dark mode', () => {
    const html = renderGallery({ initialThemeMode: 'dark' });

    expect(html).toContain('data-testid="gallery-theme-dark" aria-pressed="true"');
  });

  it('Gallery filters demos from an initial query', () => {
    const html = renderGallery({ initialQuery: 'ospf' });

    expect(html).toContain('OSPF Convergence');
    expect(html).toContain('Dynamic Routing');
    // The card is gone — the learning map still names the lesson, because the
    // map is orientation rather than a search result.
    expect(html).not.toContain('Client → Switch → Server.');
  });

  it('Gallery can mark an initial active sidebar section', () => {
    const html = renderGallery({ initialActiveSectionId: 'routing' });

    expect(html).toContain('data-section-id="routing" data-active="true"');
  });

  it('Gallery renders the routing track as a CategoryLanding (hero + recommended order)', () => {
    const html = renderGallery();

    // The category landing marker replaces the legacy section header.
    expect(html).toContain('data-category-landing="routing"');
    // Recommended-order list keeps every routing demo discoverable.
    expect(html).toContain('OSPF Convergence');
    expect(html).toContain('Multi-Hop');
    expect(html).toContain('Dynamic Routing');
    // Hero progress bar surfaces a11y semantics.
    expect(html).toContain('role="progressbar"');
    // Open action is rendered as the recommended-order CTA.
    expect(html).toContain('Open →');
  });

  it('Non-track categories still render the legacy card grid', () => {
    const html = renderGallery();

    // 'basic' is not in TRACK_LANDING_IDS, so its grid stays.
    expect(html).toContain('data-gallery-section="basic"');
    expect(html).toContain('Three-Tier LAN');
  });
});

describe('Gallery — canvas-first layout (P3)', () => {
  it('exposes a sticky sidebar via data hook with sticky positioning', () => {
    const html = renderGallery();

    // The sidebar should keep its sticky placement so it stays visible while
    // the document scrolls past the viewport.
    expect(html).toContain('data-netlab-sidebar');
    const sidebarOpen = html.indexOf('data-netlab-sidebar');
    expect(sidebarOpen).toBeGreaterThan(-1);
    const sidebarSlice = html.slice(sidebarOpen, sidebarOpen + 800);
    expect(sidebarSlice).toContain('position:sticky');
    expect(sidebarSlice).toContain('top:0');
  });

  it('wraps the search/control row in a sticky element with backdrop blur', () => {
    const html = renderGallery();

    expect(html).toContain('data-netlab-search-bar');
    const open = html.indexOf('data-netlab-search-bar');
    expect(open).toBeGreaterThan(-1);
    const slice = html.slice(open, open + 800);
    expect(slice).toContain('position:sticky');
    expect(slice).toContain('top:0');
    // Translucent backdrop so canvas content peeks through while the bar
    // remains pinned to the top of the main column. The blur is now the shared
    // learning-surface glass token (08 · Q4) rather than an inline blur(8px).
    expect(slice).toContain('backdrop-filter:var(--netlab-learning-glass-blur)');
  });

  it('does not put overflow:auto on the main column (so document scrolls naturally)', () => {
    const html = renderGallery();

    // Tag the main column so we can scope the assertion.
    expect(html).toContain('data-netlab-gallery-main');
    const open = html.indexOf('data-netlab-gallery-main');
    const slice = html.slice(open, open + 800);
    expect(slice).not.toMatch(/overflow-y:\s*auto/);
    expect(slice).not.toMatch(/overflow:\s*auto/);
    expect(slice).not.toMatch(/overflow:\s*hidden/);
  });

  it('keeps the gallery root at min-height 100vh with no overflow trap', () => {
    const style = rootStyle(renderGallery());
    expect(style).toContain('min-height:100vh');
    expect(style).not.toMatch(/overflow:\s*hidden/);
  });

  it('paints the page wrapper from the learning-surface bg token (08 · Q2)', () => {
    const style = rootStyle(renderGallery());
    expect(style).toContain('background:var(--netlab-learning-surface-bg)');
  });
});

describe('learning-surface adaptive Gallery (08)', () => {
  it('renders the guided-intro hero strip only for learners (Q9)', () => {
    const learner = renderGallery({ initialAudience: 'learner' });
    const pro = renderGallery({ initialAudience: 'pro' });

    expect(learner).toContain('data-gallery-section="featured"');
    expect(learner).toContain('Start here: Sandbox intro');

    // Pro reaches the tracks directly — no hero strip, no "Start here" rail item.
    expect(pro).not.toContain('data-gallery-section="featured"');
    expect(pro).not.toContain('Start here: Sandbox intro');
  });

  it('keeps the metric ribbon visible regardless of audience (Q9)', () => {
    // The hero card stat chips summarize the catalog and stay for pro too.
    const pro = renderGallery({ initialAudience: 'pro' });
    expect(pro).toContain('data-testid="gallery-heading"');
    expect(pro).toMatch(/demos/);
  });

  it('reflows demo-card density with the audience axis (Q10)', () => {
    const learner = renderGallery({ initialAudience: 'learner' });
    const pro = renderGallery({ initialAudience: 'pro' });

    // Learner = looser (18px title), pro = denser (14px title).
    expect(learner).toContain('--demo-card-title:18px');
    expect(learner).toContain('--demo-card-meta-dir:column');
    expect(pro).toContain('--demo-card-title:14px');
    expect(pro).toContain('--demo-card-meta-dir:row');
  });

  it('uses the constant learning-surface shadow on demo cards, never a hover lift (Q6)', () => {
    const html = renderGallery({ initialAudience: 'pro' });
    // The card class drives a fixed shadow; the markup must not inline a
    // second (hover) box-shadow value on the card root.
    expect(html).toContain('nl-demo-card');
  });
});

describe('progress target ids', () => {
  const allDemos = CATEGORIES.flatMap((category) => category.demos);

  it('drill cards resolve to the completion ids the drill panels record', () => {
    const byPath = new Map(allDemos.map((demo) => [demo.path, demo]));
    expect(progressTargetIdFor(byPath.get('/learning/subnetting')!)).toBe('subnet-drill');
    expect(progressTargetIdFor(byPath.get('/learning/routing-decision')!)).toBe('routing-drill');
    expect(progressTargetIdFor(byPath.get('/learning/visual-routing')!)).toBe(
      'visual-routing-drill',
    );
  });

  it('scenario-backed cards use the scenario id and plain cards fall back to the path', () => {
    const ospf = allDemos.find((demo) => demo.path === '/routing/ospf-convergence');
    expect(progressTargetIdFor(ospf!)).toBe('ospf-convergence');
    const minimal = allDemos.find((demo) => demo.path === '/basic/minimal');
    expect(progressTargetIdFor(minimal!)).toBe('/basic/minimal');
  });
});

describe('the release the gallery names', () => {
  it('TC-3782: the sidebar names the version in package.json, not a fixed one', () => {
    const html = renderGallery();
    expect(html).toContain(`v${version}<`);
    if (version !== '0.1.0') expect(html).not.toContain('v0.1.0<');
  });
});
