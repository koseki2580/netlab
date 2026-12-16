import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

/**
 * REQ-630..634 — the Dynamic Routing lesson asks, the learner predicts, and the
 * packet answers. Every answer used to be in the first paragraph of the page.
 */
const D = {
  question: 'dynamic-question',
  pick: (id: string) => `dynamic-pick-${id}`,
  act: 'dynamic-act',
  next: 'dynamic-next',
  again: 'dynamic-again',
  verdict: 'dynamic-verdict',
  how: 'dynamic-how',
  cost: 'dynamic-r1-cost',
  tables: 'dynamic-all-tables',
  route: (router: string) => `dynamic-route-${router}-10.4.0.0/24`,
  bgpStep: (id: string) => `dynamic-bgp-step-${id}`,
  free: 'dynamic-step-free',
  fail: (edge: string) => `dynamic-fail-${edge}`,
  sendFree: 'dynamic-free-send',
  freePath: 'dynamic-free-path',
} as const;

const moving = (page: Page) =>
  page.locator(`[data-testid="${SEL.canvas.packet}"][data-moving="true"]`);

/** Predict, take the action, and check nothing is given away while the packet moves. */
async function predict(page: Page, pick: string) {
  await expect(page.getByTestId(D.act)).toBeDisabled();
  await page.getByTestId(D.pick(pick)).click();
  await page.getByTestId(D.act).click();
  await expect(moving(page).first()).toBeVisible();
  await expect(page.getByTestId(D.verdict)).toHaveCount(0);
  await expect(page.getByTestId(D.route('r1'))).toHaveCount(0);
  await expect(page.getByTestId(D.verdict)).toBeVisible();
  await expect(moving(page)).toHaveCount(0);
}

test.describe('on a desktop', () => {
  test.use({ viewportPreset: 'desktop', appLocale: 'en' });

  test('TC-3516: RIP takes the slow direct link, then both others when it fails', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/routing/dynamic');
    await expect(page.getByTestId(D.question)).toBeVisible();
    await expect(page.getByTestId('dynamic-summary')).toHaveCount(0);
    await predict(page, 'r2');
    const verdict = page.getByTestId(D.verdict);
    await expect(verdict).toHaveAttribute('data-right', 'false');
    await expect(verdict).toContainText('C1 → R1 → R4 → C2');
    await expect(verdict).toContainText('12 ms');
    await page.getByTestId(D.tables).locator('summary').click();
    await expect(page.getByTestId(D.route('r1'))).toContainText('next-hop: 10.0.14.2');

    await page.getByTestId(D.next).click();
    await predict(page, 'r2+r3');
    await expect(verdict).toHaveAttribute('data-right', 'true');
    await expect(verdict).toContainText(/C1 → R1 → R[23] → R4 → C2/);
    await expect(page.getByTestId(D.how)).toContainText('every 30 seconds');
  });

  test('TC-3518: inside one AS the IGP cost picks the exit, before the BGP Identifier', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/routing/dynamic?protocol=bgp');
    await page.getByTestId('dynamic-step-bgp-igp').click();
    await page.getByTestId(D.cost).selectOption('5');
    await predict(page, 'r3');
    await expect(page.getByTestId(D.verdict)).toHaveAttribute('data-right', 'true');
    await expect(page.getByTestId(D.verdict)).toContainText('C1 → R1 → R3 → R4 → C2');
    await expect(page.getByTestId(D.bgpStep('ebgp'))).toHaveAttribute('data-result', 'tie');
    await expect(page.getByTestId(D.bgpStep('igp-cost'))).toHaveAttribute('data-result', 'decides');
    await expect(page.getByTestId(D.bgpStep('identifier'))).toHaveAttribute(
      'data-result',
      'unreached',
    );
  });

  test('TC-3519: under “Try it yourself” a failed link changes the way and the tables', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/routing/dynamic?protocol=ospf');
    await page.getByTestId(D.free).click();
    await expect(page.getByTestId(D.route('r1'))).toContainText('next-hop: 10.0.12.2');
    await page.getByTestId(D.fail('e-r2-r4')).click();
    await expect(page.getByTestId(D.route('r1'))).toContainText('next-hop: 10.0.13.2');
    await page.getByTestId(D.sendFree).click();
    await expect(page.getByTestId(D.freePath)).toContainText('C1 → R1 → R3 → R4 → C2');
    await page.getByTestId(D.fail('e-r3-r4')).click();
    await expect(page.getByTestId(D.freePath)).toHaveCount(0);
    await expect(page.getByTestId(D.route('r1'))).toHaveCount(0);
  });
});

test.describe('in Japanese', () => {
  test.use({ viewportPreset: 'desktop', appLocale: 'ja' });

  test('TC-3517: the learner sets the OSPF cost, adds up both ways and is told the totals', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/routing/dynamic?protocol=ospf');
    await page.getByTestId(D.cost).selectOption('5');
    await predict(page, 'r3');
    const verdict = page.getByTestId(D.verdict);
    await expect(verdict).toContainText('予想どおり');
    await expect(verdict).toContainText('R2 経由は 5 + 1 + 1 = 7、R3 経由は 3 + 1 + 1 = 5');
    await page.getByTestId(D.again).click();
    await page.getByTestId(D.cost).selectOption('3');
    await predict(page, 'r3');
    await expect(verdict).toHaveAttribute('data-right', 'false');
    await expect(verdict).toContainText('両方の道を残し');

    await page.getByTestId(D.next).click();
    await predict(page, 'r3');
    await expect(verdict).toHaveAttribute('data-right', 'true');
    await expect(page.getByTestId(D.how)).toContainText('SPF');
  });
});

test.describe('on a phone', () => {
  test.use({ viewportPreset: 'phone', appLocale: 'ja' });

  test('TC-3519: the whole diagram is in view while the packet moves', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/routing/dynamic');
    await page.getByTestId(D.pick('r4')).tap();
    await page.getByTestId(D.act).tap();
    await expect(moving(page).first()).toBeVisible();
    const canvas = (await page.getByTestId(SEL.canvas.root).boundingBox())!;
    expect(canvas.y).toBeGreaterThanOrEqual(0);
    expect(canvas.y + canvas.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    await expect(page.getByTestId(D.verdict)).toHaveAttribute('data-right', 'true');
  });
});
