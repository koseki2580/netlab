import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures/harness';
import { excludingCanvasInternals } from './axe';
import { SEL } from './selectors';

test(
  'observability demo records NetFlow and sFlow annotations',
  { tag: '@smoke' },
  async ({ page, demoPage }) => {
    await demoPage.goto('/networking/observability');

    // SW1 copies one packet in 4: the fourth send is the one it samples.
    for (let sent = 1; sent <= 4; sent += 1) {
      await page.getByTestId(SEL.demo.observabilityFlow).click();
      await expect(page.getByTestId('observability-flow-kind')).toHaveCount(sent);
    }

    const traceLog = page.getByTestId(SEL.demo.traceLog).first();
    // The timeline narrates for a learner rather than printing event kinds, so
    // assert what is actually on screen: a flow record with counters, and a
    // numbered sample.
    await expect(traceLog).toContainText('netflow update');
    await expect(traceLog).toContainText('packets');
    await page.getByTestId(SEL.demo.observabilitySflow).click();
    await expect(traceLog).toContainText('sflow sample #');

    const results = await excludingCanvasInternals(new AxeBuilder({ page }))
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(results.violations).toEqual([]);
  },
);

// TC-242: the router's flow cache keeps counting the same flow across sends.
test('observability demo accumulates the NetFlow record across sends', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/observability');
  const traceLog = page.getByTestId(SEL.demo.traceLog).first();

  await page.getByTestId(SEL.demo.observabilityFlow).click();
  await expect(traceLog).toContainText('netflow update 1 packets 37 bytes');

  await page.getByTestId(SEL.demo.observabilityFlow).click();
  await expect(traceLog).toContainText('netflow update 2 packets 74 bytes');
});

/** REQ-680 — predict what a counter and a sampler record of the same 8 packets. */
test('TC-3622: R1 holds 2 records, SW1 copies packets 4 and 8, and the query is seen only when it is copied', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/observability');
  const send = page.getByTestId('observability-send');
  const result = page.getByTestId('observability-result');
  await expect(send).toBeDisabled();
  await page.getByTestId('observability-guess-records-2').click();
  await expect(send).toBeDisabled();
  await page.getByTestId('observability-guess-seen-both').click();
  await send.click();
  await expect(send).toBeDisabled();
  await expect(result).toHaveCount(0);
  await expect(page.getByTestId('observability-verdict')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('observability-record')).toHaveCount(2);
  await expect(page.getByTestId('observability-packet-4')).toHaveAttribute('data-copied', 'true');
  await expect(page.getByTestId('observability-packet-2')).toHaveAttribute('data-copied', 'false');
  await expect(page.getByTestId('observability-estimate-dns')).toHaveAttribute(
    'data-estimate',
    '0',
  );

  const seeQuery = page.getByTestId('challenge-see-query');
  await expect(seeQuery).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('observability-dns-4').click();
  await expect(result).toHaveCount(0);
  await page.getByTestId('observability-guess-records-2').click();
  await page.getByTestId('observability-guess-seen-both').click();
  await send.click();
  await expect(page.getByTestId('observability-estimate-dns')).toHaveAttribute(
    'data-estimate',
    '4',
  );
  await expect(seeQuery).toHaveAttribute('data-reached', 'true');
});

/** REQ-741 — SW1 itself samples at the N the learner chose. */
test('TC-3768: at 1 in 2, SW1 copies packets 2, 4, 6 and 8', async ({ page, demoPage }) => {
  await demoPage.goto('/networking/observability');
  await page.getByTestId('observability-rate-2').click();
  await page.getByTestId('observability-guess-records-2').click();
  await page.getByTestId('observability-guess-seen-both').click();
  await page.getByTestId('observability-send').click();
  await expect(page.getByTestId('observability-record')).toHaveCount(2);
  for (const place of [1, 2, 3, 4, 5, 6, 7, 8]) {
    await expect(page.getByTestId(`observability-packet-${place}`)).toHaveAttribute(
      'data-copied',
      place % 2 === 0 ? 'true' : 'false',
    );
  }
  await expect(page.getByTestId('observability-estimate-dns')).toHaveAttribute(
    'data-estimate',
    '2',
  );
});
