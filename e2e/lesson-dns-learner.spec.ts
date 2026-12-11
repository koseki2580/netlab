import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';
import { boxesOf, settled } from './fixtures/settle';
import { SEL } from './selectors';

/**
 * REQ-597..600 — the DNS lesson as a learner meets it: one plain sentence and
 * a prediction first, each term beside the message it belongs to, a diagram
 * whose cables do not run through another server, and, on a phone, the
 * buttons pinned under a diagram that stays on screen.
 */

const D = SEL.dnsLesson;
const SERVERS = ['root', 'com', 'example'] as const;

/** Play the first lookup to its end, Root predicted unless said otherwise. */
async function firstLookup(page: Page, guess: (typeof SERVERS)[number] = 'root') {
  await page.getByTestId(D.guess(guess)).click();
  await page.getByTestId(D.lookup('first')).click();
  await page.getByTestId(D.showAll).click();
  await expect(page.getByTestId(D.steps).getByRole('listitem')).toHaveCount(8);
}

/** The note drawn beside a server's box, or '' when it has none. */
async function serverNote(page: Page, id: string): Promise<string> {
  return page
    .locator(`[data-id="${id}"]`)
    .getByTestId(SEL.canvas.node)
    .evaluate((box) => {
      const content = getComputedStyle(box, '::after').content;
      if (content === 'none' || content === 'normal') return '';
      // Drawn on two lines: read as one.
      return content
        .replace(/^"|"$/g, '')
        .replace(/\\a\s?|\n/gi, ' ')
        .replace(/\s+/g, ' ');
    });
}

/** Points of a cable as drawn that fall inside one of `boxes`' boxes, by box id. */
async function cableCrossings(page: Page, edgeId: string, boxes: readonly string[]) {
  return page.evaluate(
    ({ edgeId, boxes }) => {
      const path = document.querySelector<SVGPathElement>(`[data-edge-id="${edgeId}"] path`);
      if (!path) throw new Error(`no cable ${edgeId}`);
      const matrix = path.getScreenCTM();
      if (!matrix) throw new Error('no matrix');
      const rects = boxes.map((id) => ({
        id,
        rect: document
          .querySelector(`[data-id="${id}"] [data-testid="topology-node"]`)!
          .getBoundingClientRect(),
      }));
      const hits = new Set<string>();
      const length = path.getTotalLength();
      for (let at = 0; at <= length; at += 2) {
        const point = path.getPointAtLength(at).matrixTransform(matrix);
        for (const { id, rect } of rects) {
          if (
            point.x > rect.left + 1 &&
            point.x < rect.right - 1 &&
            point.y > rect.top + 1 &&
            point.y < rect.bottom - 1
          ) {
            hits.add(id);
          }
        }
      }
      return [...hits];
    },
    { edgeId, boxes },
  );
}

async function expectNoCableThroughAnotherServer(page: Page) {
  const nodes = page.getByTestId(SEL.canvas.node);
  await expect(nodes.first()).toBeVisible();
  // Let the canvas settle on its final fit.
  await settled(() => boxesOf(nodes), { what: 'the fit' });
  for (const server of SERVERS) {
    const others = SERVERS.filter((other) => other !== server);
    expect(await cableCrossings(page, `e-${server}`, others), `R1 → ${server}`).toEqual([]);
  }
}

test.describe('English, desktop', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-3434: one plain sentence, then a prediction that gates the first lookup', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/services/dns-resolution');
    const intro = page.getByTestId(D.intro);
    await expect(intro).toContainText('the resolver finds it by asking DNS servers in turn');
    for (const term of ['RD', 'glue', 'AA', 'TTL', 'NXDOMAIN', 'SOA']) {
      await expect(intro).not.toContainText(new RegExp(`\\b${term}\\b`));
    }
    await expect(page.getByTestId(D.lookup('first'))).toBeDisabled();
    await expect(page.getByTestId(D.predictFirst)).toHaveText('Choose your prediction first.');

    await page.getByTestId(D.guess('com')).click();
    await expect(page.getByTestId(D.guess('com'))).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId(D.lookup('first')).click();
    // Not marked while the messages are still on their way.
    await expect(page.getByTestId(D.predictResult)).toHaveCount(0);
    await page.getByTestId(D.showAll).click();

    await expect(page.getByTestId(D.guess('root'))).toHaveText(/^✓ Root/);
    await expect(page.getByTestId(D.guess('com'))).toHaveText(/^✗ com/);
    await expect(page.getByTestId(D.guess('example'))).toBeDisabled();
    await expect(page.getByTestId(D.predictResult)).toHaveText(
      'Not what you predicted. A resolver with nothing remembered always starts at the root.',
    );
  });

  test('TC-3436: each term is explained under the message it first appears in', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/services/dns-resolution');
    await firstLookup(page);
    await expect(page.getByTestId(D.step(1)).getByTestId(D.term('rd'))).toContainText('RD:');
    await expect(page.getByTestId(D.step(3)).getByTestId(D.term('glue'))).toContainText('glue:');
    await expect(page.getByTestId(D.step(7)).getByTestId(D.term('aa'))).toContainText('AA:');
    await expect(page.getByTestId(D.step(7)).getByTestId(D.term('ttl'))).toContainText('TTL:');
    for (const term of ['rd', 'glue', 'aa', 'ttl'] as const) {
      await expect(page.getByTestId(D.term(term))).toHaveCount(1);
    }

    await page.getByTestId(D.lookup('missing')).click();
    await page.getByTestId(D.showAll).click();
    const nx = page.getByTestId(D.step(3));
    await expect(nx).toContainText('NXDOMAIN: no such name');
    await expect(nx.getByTestId(D.term('nxdomain'))).toContainText('NXDOMAIN:');
    await expect(nx.getByTestId(D.term('nxdomain'))).toContainText('SOA');
  });

  test('TC-3432: no cable from R1 runs through another server (desktop)', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/services/dns-resolution');
    await expectNoCableThroughAnotherServer(page);
  });

  test('TC-3433: each server asked says on the diagram what it did', async ({ page, demoPage }) => {
    await demoPage.goto('/services/dns-resolution');
    for (const server of SERVERS) expect(await serverNote(page, server)).toBe('');
    await firstLookup(page);
    await expect.poll(() => serverNote(page, 'root')).toBe('doesn’t know → ask com');
    expect(await serverNote(page, 'com')).toBe('doesn’t know → ask example.com');
    expect(await serverNote(page, 'example')).toBe('knows → answers');

    await page.getByTestId(D.lookup('cached')).click();
    await page.getByTestId(D.showAll).click();
    await expect(page.getByTestId(D.stepCount)).toContainText('answered from its cache');
    for (const server of SERVERS) expect(await serverNote(page, server)).toBe('');
  });
});

test.describe('Japanese', () => {
  test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

  test('TC-3435: the prediction reads in Japanese', async ({ page, demoPage }) => {
    await demoPage.goto('/services/dns-resolution');
    await expect(page.getByRole('radiogroup')).toContainText('予想：リゾルバは最初にどこへ聞く？');
    await expect(page.getByTestId(D.predictFirst)).toHaveText('先に予想を選んでください。');
    await firstLookup(page, 'root');
    await expect(page.getByTestId(D.predictResult)).toHaveText(
      '予想どおりです。何も覚えていないリゾルバは、いつもルートから聞き始めます。',
    );
    await expect(page.getByTestId(D.step(3)).getByTestId(D.term('glue'))).toContainText('グルー：');
    await expect.poll(() => serverNote(page, 'root')).toBe('知らない → com に聞いて');
  });
});

test.describe('phone', () => {
  test.use({ appLocale: 'en', viewportPreset: 'phone' });

  test('TC-3437: the buttons sit under a diagram that stays on screen', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/services/dns-resolution');
    const viewport = page.viewportSize()!;
    const inView = async (testId: string) => {
      const box = (await page.getByTestId(testId).boundingBox())!;
      return box.y >= 0 && box.y + box.height <= viewport.height;
    };
    const actions = page.getByTestId(D.actions);
    await expect(actions.getByTestId(D.guess('root'))).toBeVisible();
    await expect(actions.getByTestId(D.lookup('missing-cached'))).toBeVisible();
    expect(await inView(D.diagram)).toBe(true);
    expect(await inView(D.lookup('missing-cached'))).toBe(true);

    await page.getByTestId(D.guess('root')).tap();
    await page.getByTestId(D.lookup('first')).tap();
    await page.getByTestId(D.steps).scrollIntoViewIfNeeded();
    expect(await inView(D.diagram)).toBe(true);
    await page.getByTestId(D.showAll).tap();
    await page.getByTestId(D.step(8)).scrollIntoViewIfNeeded();
    expect(await inView(D.diagram)).toBe(true);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('TC-3432: no cable from R1 runs through another server (phone)', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/services/dns-resolution');
    await expectNoCableThroughAnotherServer(page);
  });
});
