import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures/harness';
import { excludingCanvasInternals } from './axe';
import { SEL } from './selectors';

test(
  'IPv6 demo delivers ICMPv6 echo through dual-stack routing',
  { tag: '@smoke' },
  async ({ page, demoPage }) => {
    await demoPage.goto('/networking/ipv6');

    await page.getByTestId(SEL.demo.ipv6SendEcho).click();

    // The IPv6 demo prints hop annotations into the per-demo trace log container.
    const traceLog = page.getByTestId(SEL.demo.traceLog).first();
    await expect(traceLog).toContainText('ICMPv6 hops');
    // The node's real label, so this asserts the echo reached the server rather
    // than that the word appears somewhere in some casing.
    await expect(traceLog).toContainText('Dual-stack Server');
    await expect(traceLog).toContainText('2001:db8:2::20');

    const results = await excludingCanvasInternals(new AxeBuilder({ page }))
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(results.violations).toEqual([]);
  },
);

/** REQ-449 — reached by who the engine made ask by NDP on the last echo (TC-2889, TC-3062). */
test('TC-2889: the challenges show from the start; an echo to R1 before the Server leaves R1 the only one asking', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/ipv6');
  const first = page.getByTestId('challenge-router-only-asks');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-router-only-asks-hint')).toHaveCount(0);
  await page.getByTestId('challenge-router-only-asks-hint-button').click();
  await expect(page.getByTestId('challenge-router-only-asks-hint')).toBeVisible();

  // The Server first: the Client and R1 both ask; the second Server echo asks nobody.
  await page.getByTestId(SEL.demo.ipv6SendEcho).click();
  await demoPage.waitForTraceCount(1);
  await page.getByTestId(SEL.demo.ipv6SendEcho).click();
  await demoPage.waitForTraceCount(2);
  await expect(first).toHaveAttribute('data-reached', 'false');

  // Start over, echo R1 first (the Client alone asks), then the Server (R1 alone asks).
  await page.getByTestId('ipv6-forget').click();
  await page.getByTestId('ipv6-echo-target').selectOption('2001:db8:1::1');
  await page.getByTestId(SEL.demo.ipv6SendEcho).click();
  await expect(page.getByTestId('challenge-client-only-asks')).toHaveAttribute(
    'data-reached',
    'true',
  );
  await page.getByTestId('ipv6-echo-target').selectOption('2001:db8:2::20');
  await page.getByTestId(SEL.demo.ipv6SendEcho).click();
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-router-only-asks-why')).toContainText('ff02::1:ff00:20');
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '2');
});
