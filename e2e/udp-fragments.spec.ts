import { expect, test } from './fixtures/harness';

/**
 * REQ-615 — the large UDP send asks how many pieces before it goes, then
 * sends the three IPv4 fragments one after another and lists them.
 */
test.use({ appLocale: 'en', viewportPreset: 'desktop' });

test('TC-3477: nothing goes before the guess; then three pieces, with their offsets and MF flags', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/udp');
  await page.getByTestId('udp-send-large').click();

  await expect(page.getByTestId('udp-pieces-question')).toContainText('4028 B');
  // Nothing has been sent yet: no result, no trace.
  await expect(page.getByTestId('udp-sent-result')).toHaveCount(0);
  await expect(page.getByTestId('udp-fragments')).toHaveCount(0);

  await page.getByTestId('udp-pieces-guess-2').click();
  await expect(page.getByTestId('udp-piece-crossing')).toBeVisible();
  const cut = page.getByTestId('udp-fragments');
  await expect(cut).toHaveAttribute('data-pieces', '3', { timeout: 15_000 });
  await expect(page.getByTestId('udp-pieces-verdict')).toHaveAttribute('data-correct', 'false');
  await expect(page.getByTestId('udp-pieces-verdict')).toContainText('it took 3 pieces');

  const rows = [
    ['offset 0 ', 'MF=1', 'total length 1500 B'],
    ['offset 185 ', 'MF=1', 'total length 1500 B'],
    ['offset 370 ', 'MF=0', 'total length 1068 B'],
  ];
  for (const [index, row] of rows.entries()) {
    for (const part of row) {
      await expect(page.getByTestId(`udp-fragment-${index + 1}`)).toContainText(part);
    }
  }
  // Three packets were recorded, one per piece.
  await expect(page.getByTestId('udp-fragments-note')).toContainText('1480 + 1480 + 1048 = 4008 B');
  await page.screenshot({ path: test.info().outputPath('udp-fragments.png') });
});
