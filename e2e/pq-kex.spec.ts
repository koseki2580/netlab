import { expect, test } from './fixtures/harness';

/** REQ-383 — post-quantum key exchange: predict the group that always holds, then the cost (TC-1874). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-1874: only the hybrid holds in every case, and its ClientHello takes two segments', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/post-quantum');
  await expect(page.getByTestId('pq-reveal-button')).toBeDisabled();
  await page.getByTestId('pq-guess-mlkem768').click();
  await page.getByTestId('pq-reveal-button').click();
  await expect(page.getByTestId('pq-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('pq-x25519-quantum')).toHaveAttribute('data-holds', 'false');
  await expect(page.getByTestId('pq-mlkem768-mlkem-flaw')).toHaveAttribute('data-holds', 'false');
  for (const attacker of ['classical', 'quantum', 'mlkem-flaw']) {
    await expect(page.getByTestId(`pq-x25519mlkem768-${attacker}`)).toHaveAttribute(
      'data-holds',
      'true',
    );
  }
  await expect(page.getByTestId('pq-size-x25519')).toContainText('セグメント 1 個');
  await expect(page.getByTestId('pq-size-x25519mlkem768')).toContainText('1216 B');
  await expect(page.getByTestId('pq-size-x25519mlkem768')).toContainText('セグメント 2 個');
  await expect(page.getByTestId('pq-size-x25519mlkem768')).toContainText('0x11ec');
});

test('TC-3127: after the reveal, a 244-byte rest of the ClientHello reaches the first challenge after an estimate', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/post-quantum');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('pq-guess-x25519mlkem768').click();
  await page.getByTestId('pq-reveal-button').click();
  const first = page.getByTestId('challenge-hybrid-one-segment');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-hybrid-one-segment-hint')).toHaveCount(0);
  await page.getByTestId('challenge-hybrid-one-segment-hint-button').click();
  await expect(page.getByTestId('challenge-hybrid-one-segment-hint')).toBeVisible();
  await page.getByTestId('challenge-hybrid-one-segment-estimate-input').fill('276');
  await page.getByTestId('challenge-hybrid-one-segment-estimate-set').click();
  await page.getByTestId('pq-rest').fill('244');
  await expect(page.getByTestId('pq-size-x25519mlkem768')).toHaveAttribute('data-segments', '1');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-hybrid-one-segment-why')).toBeVisible();
  await expect(page.getByTestId('challenge-hybrid-one-segment-estimate-result')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});
