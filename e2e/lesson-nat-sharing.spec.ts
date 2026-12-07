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
    const first = page.getByTestId('challenge-reply-shared');
    await page.getByTestId('nat-send-client-a').click();
    await expect(first).toHaveAttribute('data-reached', 'false');
    await expect(page.getByTestId('challenge-reply-shared-hint')).toHaveCount(0);
    await page.getByTestId('challenge-reply-shared-hint-button').click();
    await expect(page.getByTestId('challenge-reply-shared-hint')).toBeVisible();
    await page.getByTestId('nat-send-client-b').click();
    await expect(first).toHaveAttribute('data-reached', 'false');
    // The reply to B's port, read from the table: A holds 1024, B 1025.
    await page.getByTestId('nat-send-reply-1025').click();
    await expect(first).toHaveAttribute('data-reached', 'true');
    await expect(page.getByTestId('challenge-reply-shared-why')).toContainText('203.0.113.1:1025');
    await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
  });
});

/** REQ-449 — the goals are there before a send; the reply and the inbound port are the learner's to pick. */
test.describe('challenges need the table and the setting', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-3058: a reply to A’s port and an inbound to port 80 reach nothing; B’s port and 8080 do', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/simulation/nat');
    const shared = page.getByTestId('challenge-reply-shared');
    const forward = page.getByTestId('challenge-forward-in');
    await expect(shared).toHaveAttribute('data-reached', 'false');
    await expect(forward).toHaveAttribute('data-reached', 'false');

    await page.getByTestId('nat-send-client-a').click();
    await page.getByTestId('nat-send-client-b').click();
    await page.getByTestId('nat-send-reply-1024').click();
    await expect(page.getByTestId('nat-reply-result')).toContainText('Client A');
    await expect(shared).toHaveAttribute('data-reached', 'false');

    await expect(page.getByTestId('nat-send-inbound')).toHaveText(
      '▶ Send in from 198.51.100.10:55000 to 203.0.113.1:80',
    );
    await page.getByTestId('nat-send-inbound').click();
    await expect(forward).toHaveAttribute('data-reached', 'false');
    await page.getByTestId('nat-inbound-port').selectOption('8080');
    await page.getByTestId('nat-send-inbound').click();
    await expect(forward).toHaveAttribute('data-reached', 'true');
    await expect(page.getByTestId('challenge-forward-in-why')).toContainText('203.0.113.1:8080');

    await page.getByTestId('nat-send-reply-1025').click();
    await expect(shared).toHaveAttribute('data-reached', 'true');
    await expect(page.getByTestId('challenge-reply-shared-why')).toContainText('203.0.113.1:1025');
    await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '2');
  });
});
