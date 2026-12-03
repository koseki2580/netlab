import { expect, test } from './fixtures/harness';

/** REQ-407 — voice over IP: predict the negotiated codec, then the jitter buffer (TC-2118, TC-2119). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-2118: a G.711-only callee answers with G.711, RTP flows to the SDP ports, and no common codec gives 488', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/voip');
  await expect(page.getByTestId('voip-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('voip-ladder')).toHaveCount(0);
  await page.getByTestId('voip-guess-opus').click();
  await page.getByTestId('voip-reveal-button').click();
  await expect(page.getByTestId('voip-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('voip-chosen')).toHaveAttribute('data-codec', 'pcmu');
  await expect(page.getByTestId('voip-chosen')).toHaveAttribute('data-status', '200');
  await expect(page.getByTestId('voip-rtp')).toHaveAttribute(
    'data-caller-sends-to',
    '198.51.100.20:52000',
  );
  await expect(page.getByTestId('voip-rtp')).toHaveAttribute(
    'data-callee-sends-to',
    '192.0.2.10:49170',
  );
  await expect(page.getByTestId('voip-bw-pcmu')).toHaveAttribute('data-ip-kbps', '80');
  await page.getByTestId('voip-ptime-10').click();
  await expect(page.getByTestId('voip-bw-pcmu')).toHaveAttribute('data-ip-kbps', '96');
  await page.getByTestId('voip-callee-g722-only').click();
  await expect(page.getByTestId('voip-chosen')).toHaveAttribute('data-status', '488');
  await expect(page.getByTestId('voip-rtp')).toHaveCount(0);
});

test('TC-2119: a 60 ms jitter buffer is the smallest choice under 1 % loss, and the buffer can be set', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/voip');
  await page.getByTestId('voip-guess-pcmu').click();
  await page.getByTestId('voip-reveal-button').click();
  await expect(page.getByTestId('voip-buffer-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('voip-buffer-results')).toHaveCount(0);
  await page.getByTestId('voip-buffer-guess-40').click();
  await page.getByTestId('voip-buffer-reveal-button').click();
  await expect(page.getByTestId('voip-buffer-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('voip-buffer-row-20')).toHaveAttribute('data-loss', '22');
  await expect(page.getByTestId('voip-buffer-row-40')).toHaveAttribute('data-loss', '6');
  await expect(page.getByTestId('voip-buffer-row-60')).toHaveAttribute('data-loss', '0');
  await expect(page.getByTestId('voip-buffer-row-60')).toHaveAttribute('data-delay', '120');
  await expect(page.getByTestId('voip-buffer-custom')).toHaveAttribute('data-late', '3');
  await page.getByTestId('voip-buffer-slider').fill('52');
  await expect(page.getByTestId('voip-buffer-custom')).toHaveAttribute('data-late', '0');
  await expect(page.getByTestId('voip-buffer-custom')).toHaveAttribute('data-delay', '112');
});

test('TC-2987: after the reveal, a G.722-only callee reaches the refused call and a callee with both codecs does not', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/voip');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('voip-guess-opus').click();
  await page.getByTestId('voip-reveal-button').click();
  const first = page.getByTestId('challenge-refused-488');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-refused-488-hint')).toHaveCount(0);
  await page.getByTestId('challenge-refused-488-hint-button').click();
  await expect(page.getByTestId('challenge-refused-488-hint')).toBeVisible();
  await page.getByTestId('voip-callee-both').click();
  await expect(page.getByTestId('voip-chosen')).toHaveAttribute('data-status', '200');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('voip-callee-g722-only').click();
  await expect(page.getByTestId('voip-chosen')).toHaveAttribute('data-status', '488');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-refused-488-why')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-3017: with the answer rule off, the G.722-only callee answers 200 OK with G.722, the ladder says no voice gets through, and restoring it returns the learner’s callee', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/voip');
  await page.getByTestId('voip-guess-pcmu').click();
  await page.getByTestId('voip-reveal-button').click();
  // The learner's own callee before the rule is broken.
  await page.getByTestId('voip-callee-both').click();
  const chosen = page.getByTestId('voip-chosen');
  await expect(chosen).toHaveAttribute('data-codec', 'opus');
  const id = 'rulebreak-voip-answer-from-offer';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-refused`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  const ladder = page.getByTestId('voip-ladder');
  await expect(ladder).toHaveAttribute('data-broken', 'true');
  await expect(page.getByTestId('voip-rule-off')).toContainText('音声は届きません');
  await expect(chosen).toHaveAttribute('data-status', '200');
  await expect(chosen).toHaveAttribute('data-codec', 'g722');
  await expect(chosen).toContainText('G.722');
  await expect(page.getByTestId('voip-callee-both')).toBeDisabled();
  await expect(page.getByTestId('voip-callee-g722-only')).toBeDisabled();
  await page.getByTestId(`${id}-show`).click();
  await expect(ladder).toBeInViewport();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('voip-rule-off')).toHaveCount(0);
  await expect(ladder).toHaveAttribute('data-broken', 'false');
  await expect(page.getByTestId('voip-callee-both')).toBeEnabled();
  await expect(chosen).toHaveAttribute('data-codec', 'opus');
});
