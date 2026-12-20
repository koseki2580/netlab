/**
 * REQ-793 to REQ-795, REQ-800 — the HA lesson's LACP bundle: its two members on the
 * diagram, which member each flow is hashed onto, and where flow A goes when
 * fa0/1 fails, each predicted before the lesson says.
 */
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';

const member = (page: Page, id: string) => page.locator(`[data-edge-id="po1-${id}"]`);

test.describe('at 1280×720 in English', () => {
  test.use({ appLocale: 'en' });
  test.beforeEach(async ({ page }) => page.setViewportSize({ width: 1280, height: 720 }));

  test('TC-3873: both members are drawn, the hash is predicted, and a failed member is drawn down while po1 stays up', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/ha');
    await expect(member(page, 'fa0-1')).toHaveAttribute('data-edge-state', 'up');
    await expect(member(page, 'fa0-2')).toHaveAttribute('data-edge-state', 'up');
    await expect(page.getByTestId('ha-lacp-key')).toContainText('fa0/1: blue line');
    await expect(page.getByTestId('lacp-member')).toHaveCount(0);
    await expect(page.getByTestId('ha-lacp-send')).toBeDisabled();

    await page.getByTestId('ha-lacp-guess-a-fa0-2').click();
    await page.getByTestId('ha-lacp-guess-b-fa0-2').click();
    await page.getByTestId('ha-lacp-send').click();
    const verdict = page.getByTestId('ha-lacp-verdict');
    await expect(verdict).toHaveAttribute('data-right', 'false');
    await expect(verdict).toContainText('51514 and 51516');
    await expect(page.getByTestId('ha-lacp-guess-a-fa0-1')).toContainText('✓');
    await expect(page.getByTestId('ha-lacp-guess-a-fa0-2')).toContainText('✗');
    await expect(page.getByTestId('ha-lacp-guess-b-fa0-2')).toContainText('✓');
    await expect(page.getByTestId('lacp-member')).toContainText('uses fa0/1');
    await expect(page.getByTestId('lacp-flow-b')).toContainText('uses fa0/2');

    await expect(page.getByTestId('ha-lacp-fail-send')).toBeDisabled();
    await page.getByTestId('ha-lacp-guess-moved-fa0-2').click();
    await page.getByTestId('ha-lacp-fail-send').click();
    await expect(member(page, 'fa0-1')).toHaveAttribute('data-edge-state', 'down');
    await expect(member(page, 'fa0-2')).toHaveAttribute('data-edge-state', 'up');
    const failed = page.getByTestId('ha-lacp-fail-verdict');
    await expect(failed).toHaveAttribute('data-right', 'true');
    await expect(failed).toContainText('did not move');
    await expect(failed).toContainText('po1 stays up');
    await expect(page.getByTestId('member-count')).toContainText('1 active member');
    await expect(page.getByTestId('lacp-member')).toContainText('uses fa0/2');

    await page.getByTestId('ha-fail-lacp').click();
    await expect(member(page, 'fa0-1')).toHaveAttribute('data-edge-state', 'up');
    await expect(page.getByTestId('lacp-member')).toContainText('uses fa0/1');
  });
});

/**
 * Records, every frame, where the packet's dot is while it moves, and which
 * member link of po1 each place lies on (within a few pixels of that link's
 * drawn path). `crossings` gives the members in the order the dot was seen on
 * them, repeats folded.
 */
async function watchMembers(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __lacpSeen: string[]; __lacpWatching: boolean };
    w.__lacpSeen = [];
    if (w.__lacpWatching) return;
    w.__lacpWatching = true;
    const pathPoints = (id: string) => {
      const path = document.querySelector<SVGPathElement>(`[data-edge-id="po1-${id}"] path`);
      const matrix = path?.getScreenCTM();
      if (!path || !matrix) return [];
      const length = path.getTotalLength();
      return Array.from({ length: 41 }, (_, index) => {
        const point = path.getPointAtLength((length * index) / 40);
        return new DOMPoint(point.x, point.y).matrixTransform(matrix);
      });
    };
    const near = (points: DOMPoint[], x: number, y: number) =>
      Math.min(...points.map((point) => Math.hypot(point.x - x, point.y - y)));
    const tick = () => {
      const marker = document.querySelector('[data-testid="canvas-packet"]');
      if (marker?.getAttribute('data-moving') === 'true') {
        const box = marker.getBoundingClientRect();
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        const distances = ['fa0-1', 'fa0-2'].map((id) => [id, near(pathPoints(id), x, y)] as const);
        const [best] = [...distances].sort((a, b) => a[1] - b[1]);
        const other = distances.find((entry) => entry !== best)!;
        // On a member: close to its path and clearly closer than to the other's.
        if (best && best[1] < 4 && other[1] > best[1] + 3) {
          if (w.__lacpSeen[w.__lacpSeen.length - 1] !== best[0]) w.__lacpSeen.push(best[0]);
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
const crossings = (page: Page) =>
  page.evaluate(() => (window as unknown as { __lacpSeen: string[] }).__lacpSeen);

test.describe('the packets over po1, at 1280×720 in English', () => {
  test.use({ appLocale: 'en' });
  test.beforeEach(async ({ page }) => page.setViewportSize({ width: 1280, height: 720 }));

  test('TC-3895: flow A is seen on fa0/1 and then flow B on fa0/2, and after fa0/1 fails flow A on fa0/2, each before its verdict', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/ha');
    // Flow A guessed wrong, on fa0/2: its ✗ waits for the packet too.
    await page.getByTestId('ha-lacp-guess-a-fa0-2').click();
    await page.getByTestId('ha-lacp-guess-b-fa0-2').click();
    await watchMembers(page);
    await page.getByTestId('ha-lacp-send').click();
    // While the packets travel, nothing says where they went.
    await expect(page.getByTestId('ha-lacp-sending')).toBeVisible();
    await expect(page.getByTestId('ha-lacp-verdict')).toHaveCount(0);
    await expect(page.getByTestId('lacp-member')).toHaveCount(0);
    await expect(page.getByTestId('ha-lacp-guess-a-fa0-2')).not.toContainText('✗');
    await expect(page.getByTestId('ha-lacp-verdict')).toHaveAttribute('data-right', 'false', {
      timeout: 30_000,
    });
    expect(await crossings(page)).toEqual(['fa0-1', 'fa0-2']);
    await expect(page.getByTestId('ha-lacp-guess-a-fa0-1')).toContainText('✓');
    await expect(page.getByTestId('ha-lacp-guess-a-fa0-2')).toContainText('✗');

    await page.getByTestId('ha-lacp-guess-moved-fa0-2').click();
    await watchMembers(page);
    await page.getByTestId('ha-lacp-fail-send').click();
    await expect(page.getByTestId('ha-lacp-fail-verdict')).toHaveCount(0);
    await expect(page.getByTestId('ha-lacp-fail-verdict')).toHaveAttribute('data-right', 'true', {
      timeout: 30_000,
    });
    expect(await crossings(page)).toEqual(['fa0-2']);
    await expect(page.getByTestId('lacp-member')).toContainText('uses fa0/2');
  });
});

test.describe('on a phone in Japanese', () => {
  test.use({ appLocale: 'ja', viewportPreset: 'phone' });

  test('TC-3874: the diagram stays in view and the verdicts and rows are in Japanese', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/ha');
    await demoPage.dismissBrief();
    const diagram = page.getByTestId('lesson-diagram');
    await expect(page.getByTestId('lacp-member')).toHaveCount(0);
    await page.getByTestId('ha-lacp-guess-a-fa0-1').click();
    await page.getByTestId('ha-lacp-guess-b-fa0-2').click();
    await page.getByTestId('ha-lacp-send').click();
    await expect(page.getByTestId('ha-lacp-verdict')).toContainText('予想どおりです');
    await expect(page.getByTestId('ha-lacp-verdict')).toContainText('通信 B は fa0/2');

    await page.getByTestId('ha-lacp-guess-moved-none').click();
    await page.getByTestId('ha-lacp-fail-send').click();
    await expect(diagram).toBeInViewport();
    await expect(member(page, 'fa0-1')).toHaveAttribute('data-edge-state', 'down');
    await expect(page.getByTestId('ha-lacp-fail-verdict')).toContainText('予想とちがいました');
    await expect(page.getByTestId('ha-lacp-fail-verdict')).toContainText('po1 はつながったまま');
    await expect(page.getByTestId('lacp-member')).toContainText('通信 A');
    await expect(page.getByTestId('lacp-member')).toContainText('fa0/2 を使う');
  });
});

test.describe('while the gateway changes over, at 1280×720 in English', () => {
  test.use({ appLocale: 'en' });
  test.beforeEach(async ({ page }) => page.setViewportSize({ width: 1280, height: 720 }));

  test('TC-3905: the flows wait for the new master, then reach R2 through the virtual gateway', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/ha');
    await page.getByTestId('ha-lacp-guess-a-fa0-1').click();
    await page.getByTestId('ha-lacp-guess-b-fa0-2').click();
    await page.getByTestId('ha-guess-gap-three').click();
    await page.getByTestId('ha-send').click();
    // R2's Master Down timer runs: nobody answers for 10.10.0.1 yet.
    await expect(page.getByTestId('ha-clock')).toHaveAttribute('data-done', 'false');
    const hash = page.getByTestId('ha-lacp-send');
    await expect(hash).toBeDisabled();
    await expect(hash).toHaveText('Wait for the new master');

    await expect(page.getByTestId('vrrp-master')).toContainText('R2', { timeout: 15_000 });
    await expect(hash).toBeEnabled();
    await hash.click();
    await expect(page.getByTestId('ha-lacp-verdict')).toHaveAttribute('data-right', 'true', {
      timeout: 30_000,
    });
  });
});
