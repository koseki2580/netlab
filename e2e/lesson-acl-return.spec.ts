import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

test.use({ viewportPreset: 'desktop' });

/**
 * TC-213 — the firewall lesson's return traffic matches the flow it returns for.
 *
 * The lesson offered two ways to send "HTTP from the client": its own button,
 * and the generic 「▶ パケットを送る」, which sends a different flow the
 * connection tracker has never seen. A learner who used the generic one saw
 * the return dropped and concluded the firewall blocks replies. The lesson now
 * offers only its own buttons, and a return after its HTTP arrives.
 */
test(
  'the firewall lesson returns traffic for its own HTTP flow and offers no other send',
  { tag: '@smoke' },
  async ({ page, demoPage }) => {
    await demoPage.goto('/simulation/acl');
    await expect(page.getByTestId('acl-send-http')).toBeVisible();
    await expect(
      page.getByTestId(SEL.demo.primaryAction),
      'no generic send that starts an untracked flow',
    ).toHaveCount(0);

    await page.getByTestId('acl-send-http').click();
    await page.getByTestId('acl-send-return-40000').click();
    const hops = page.getByTestId(SEL.traceFilter.hop);
    await expect(hops.last(), 'the return is delivered').toHaveAttribute('data-event', 'deliver');
  },
);

/** REQ-449 — the first challenge is reached by what the engine did: a return let in by the tracked connection. */
test.describe('challenges', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-2873: after the first send, a return on the client’s own connection reaches the first challenge', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/simulation/acl');
    // Sent first, the return has no connection and is denied.
    await page.getByTestId('acl-send-return-40000').click();
    const first = page.getByTestId('challenge-return-through');
    await expect(first).toHaveAttribute('data-reached', 'false');
    await expect(page.getByTestId('challenge-return-through-hint')).toHaveCount(0);
    await page.getByTestId('challenge-return-through-hint-button').click();
    await expect(page.getByTestId('challenge-return-through-hint')).toBeVisible();
    await page.getByTestId('acl-send-http').click();
    await page.getByTestId('acl-send-return-40000').click();
    await expect(first).toHaveAttribute('data-reached', 'true');
    await expect(page.getByTestId('challenge-return-through-why')).toContainText(
      '10.0.1.10:40000 → 203.0.113.50:80',
    );
    await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
  });
});

/** REQ-449 — goals before any send; buttons name what they send; a reply gets in only on a connection let out. */
test.describe('challenges need the connection table', () => {
  test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

  test('TC-3059: SSH and its SYN-ACK are both refused; HTTP and its SYN-ACK get through', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/simulation/acl');
    const through = page.getByTestId('challenge-return-through');
    await expect(through).toHaveAttribute('data-reached', 'false');
    await expect(page.getByTestId('challenge-default-deny')).toContainText(
      'このパケットを名指しで拒否するルールはないのに',
    );
    await expect(page.getByTestId('acl-send-ssh')).toHaveText(
      'Client:41000 → Server：SSH（ポート 22）',
    );
    await expect(page.getByTestId('acl-send-ssh')).not.toContainText('拒否');
    await expect(page.getByTestId('acl-rules')).not.toContainText('戻りの通信');

    const hops = page.getByTestId(SEL.traceFilter.hop);
    await page.getByTestId('acl-send-ssh').click();
    await page.getByTestId('acl-send-return-41000').click();
    await expect(hops.last()).toHaveAttribute('data-event', 'drop');
    await expect(through).toHaveAttribute('data-reached', 'false');

    await page.getByTestId('acl-send-http').click();
    await page.getByTestId('acl-send-return-40000').click();
    await expect(page.getByTestId('demo-trace-log')).toContainText('TCP SYN-ACK');
    await expect(through).toHaveAttribute('data-reached', 'true');
    await expect(page.getByTestId('challenge-return-through-why')).toContainText(
      'conntrack の ESTABLISHED 状態',
    );
  });
});
