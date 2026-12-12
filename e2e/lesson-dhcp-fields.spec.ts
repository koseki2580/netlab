import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

const S = SEL.dhcpFields;

test.use({ viewportPreset: 'desktop' });

/**
 * TC-3485 — the DHCP & DNS lesson asks which source address the client can use
 * before ①, answers it once DISCOVER has stopped, and shows each message's
 * BOOTP fields and options at its step, the offered address marked (REQ-619).
 */
test('TC-3485: predict the source address, then read OFFER’s fields', async ({
  page,
  demoPage,
}, testInfo) => {
  await demoPage.goto('/services/dhcp-dns');
  const card = page.getByTestId(S.card);
  await expect(page.getByTestId(S.predict)).toContainText('source IP address');
  // No glossary block before the first action.
  await expect(card).not.toContainText('REQUEST = "I will take it"');
  await expect(page.getByTestId(S.result)).toHaveCount(0);

  await page.getByTestId(S.guess('0.0.0.0')).click();
  await page.getByTestId(S.run).click();
  // While DISCOVER travels the answer waits.
  await expect(page.getByTestId(S.result)).toHaveCount(0);
  const result = page.getByTestId(S.result);
  await expect(result).toHaveAttribute('data-right', 'true');
  await expect(result).toContainText('0.0.0.0');

  const fields = page.getByTestId(S.fields);
  // At DISCOVER's first step: its fields.
  await page.getByTestId(S.step).click();
  await expect(fields).toContainText('DISCOVER');
  await expect(page.getByTestId(S.field('opt-53'))).toContainText('1 DISCOVER');
  await expect(page.getByTestId(S.field('op'))).toContainText('1 BOOTREQUEST');

  // Step on until OFFER is on screen.
  for (let i = 0; i < 12; i += 1) {
    if ((await page.getByTestId(S.position).innerText()).includes('OFFER')) break;
    await page.getByTestId(S.step).click();
  }
  await expect(page.getByTestId(S.position)).toContainText('DHCP OFFER');
  await expect(fields).toContainText('you can have this address');
  const yiaddr = page.getByTestId(S.field('yiaddr'));
  await expect(yiaddr).toContainText('192.168.1.101');
  await expect(yiaddr).toHaveAttribute('data-marked', 'true');
  await expect(page.getByTestId(S.field('opt-51'))).toContainText('86400 s (24 h)');
  await expect(page.getByTestId(S.field('opt-54'))).toContainText('192.168.1.1');
  await expect(page.getByTestId(S.field('opt-1'))).toContainText('255.255.255.0');
  await expect(page.getByTestId(S.field('opt-3'))).toContainText('192.168.1.1');
  await expect(page.getByTestId(S.field('opt-6'))).toContainText('192.168.1.53');

  await page.screenshot({ path: testInfo.outputPath('dhcp-offer.png'), fullPage: true });
});

test.describe('in Japanese', () => {
  test.use({ appLocale: 'ja' });

  /** TC-3486 — Japanese device names, consistent counts, and the ACK note on the ACK (REQ-619). */
  test('TC-3486: Japanese names, the hint counts messages, the ACK card', async ({
    page,
    demoPage,
  }, testInfo) => {
    await demoPage.goto('/services/dhcp-dns');
    const nodes = page.getByTestId(S.node);
    await expect(nodes.filter({ hasText: 'DHCP クライアント' })).toHaveCount(1);
    await expect(nodes.filter({ hasText: 'DHCP サーバ' })).toHaveCount(1);
    await expect(nodes.filter({ hasText: 'DHCP Client' })).toHaveCount(0);

    await page.getByTestId(S.run).click();
    await expect(page.getByTestId(S.stepHint)).toContainText('この 1 通は 3 ステップ、全部で 4 通');
    await expect(page.getByTestId(S.stepHint)).not.toContainText('全部で 3 ステップ');

    for (let i = 0; i < 20; i += 1) {
      const at = await page.getByTestId(S.position).innerText();
      const ack = await page.getByTestId(S.ackNote).count();
      if (at.includes('ACK') && ack > 0) break;
      await page.getByTestId(S.step).click();
    }
    await expect(page.getByTestId(S.fields)).toContainText('ACK');
    await expect(page.getByTestId(S.ackNote)).toContainText('TCP の ACK とは別');
    await page.screenshot({ path: testInfo.outputPath('dhcp-ack-ja.png'), fullPage: true });
  });
});
