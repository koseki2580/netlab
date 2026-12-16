import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

test('TC-1132, TC-1162: a ping crosses the GRE tunnel, and a changed key stops it', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/tunneling/gre');
  const predictAndSend = async () => {
    await page.getByTestId('gre-guess-read-outer').click();
    await page.getByTestId('gre-guess-end-host-b').click();
    await page.getByTestId(SEL.demo.greSend).click();
  };

  await predictAndSend();
  await expect(page.getByTestId('gre-verdict')).toContainText('to Host B');
  await expect(page.getByTestId(SEL.demo.greOuter)).toContainText('protocol 47');
  await expect(page.getByTestId(SEL.demo.greShim)).toContainText('100');
  await expect(page.getByTestId(SEL.demo.greInner)).toContainText('10.0.0.10');
  await page.getByTestId('gre-hex-tunnel').click();
  await expect(page.getByTestId(SEL.demo.greHex)).toContainText('47 (GRE)');
  await expect(page.getByTestId(SEL.demo.greHex)).toContainText('Inner Src IP');

  await page.getByTestId(SEL.demo.greKeyB).selectOption('200');
  await predictAndSend();
  await expect(page.getByTestId('gre-verdict')).toContainText('its tunnel uses 200');
});
