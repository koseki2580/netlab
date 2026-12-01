import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

test.use({ viewportPreset: 'desktop' });

/**
 * TC-198 — the NAT lesson shows many machines sharing one address.
 *
 * Five simulated learners passed the NAT question in the final test, and all
 * five said the "shared by many machines" half came from the test page's own
 * summary, not the lesson: only Client A ever sent, so the table only ever
 * held one row. The lesson now explains NAT and lets Client B send too.
 */
test(
  'two clients leave through the same global address, told apart by port',
  { tag: '@smoke' },
  async ({ page, demoPage }) => {
    await demoPage.goto('/simulation/nat');
    await expect(page.getByTestId(SEL.lesson.brief)).toBeVisible();

    await page.getByTestId('nat-send-client-a').click();
    await expect(page.getByTestId('nat-inside-global')).toHaveCount(1);
    await page.getByTestId('nat-send-client-b').click();
    await expect(page.getByTestId('nat-inside-global')).toHaveCount(2);

    const locals = await page.getByTestId('nat-inside-local').allTextContents();
    const globals = await page.getByTestId('nat-inside-global').allTextContents();
    expect(new Set(locals.map((l) => l.split(':')[0])).size, 'two different machines').toBe(2);
    const globalIps = new Set(globals.map((g) => g.split(':')[0]));
    const globalPorts = new Set(globals.map((g) => g.split(':')[1]));
    expect(globalIps.size, 'one shared global address').toBe(1);
    expect(globalPorts.size, 'kept apart by port').toBe(2);
  },
);

/** REQ-449 — the first challenge is reached by what the engine did: a reply told apart by port. */
test.describe('challenges', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-2871: after the first send, a reply to Client B while A shares the address reaches the first challenge', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/simulation/nat');
    await expect(page.getByTestId('challenges')).toHaveCount(0);
    await page.getByTestId('nat-send-client-a').click();
    const first = page.getByTestId('challenge-reply-shared');
    await expect(first).toHaveAttribute('data-reached', 'false');
    await expect(page.getByTestId('challenge-reply-shared-hint')).toHaveCount(0);
    await page.getByTestId('challenge-reply-shared-hint-button').click();
    await expect(page.getByTestId('challenge-reply-shared-hint')).toBeVisible();
    await page.getByTestId('nat-send-client-b').click();
    await expect(first).toHaveAttribute('data-reached', 'false');
    await page.getByTestId('nat-send-reply').click();
    await expect(first).toHaveAttribute('data-reached', 'true');
    await expect(page.getByTestId('challenge-reply-shared-why')).toContainText('203.0.113.1:1025');
    await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
  });
});
