import { expect, test } from './fixtures/harness';

/** REQ-403 — IPv6 Neighbor Discovery: predict NUD for a vanished neighbour, then SLAAC and DAD (TC-2079). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-2079: a stale entry for a vanished neighbour is probed three times and deleted at 48 s; SLAAC and DAD follow the controls', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/ipv6-nd');
  await expect(page.getByTestId('nd-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('nd-timeline')).toHaveCount(0);
  await page.getByTestId('nd-guess-drop-now').click();
  await page.getByTestId('nd-reveal-button').click();
  await expect(page.getByTestId('nd-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('nd-reveal')).toHaveAttribute('data-deleted-at', '48000');

  await expect(page.getByTestId('nd-final')).toHaveAttribute('data-state', 'NONE');
  await expect(page.getByTestId('nd-final')).toHaveAttribute('data-at', '48000');
  await page.getByTestId('nd-step').fill('4');
  await expect(page.getByTestId('nd-state')).toHaveAttribute('data-state', 'DELAY');
  await expect(page.getByTestId('nd-state')).toHaveAttribute('data-at', '40000');
  await page.getByTestId('nd-scenario-stays').click();
  await expect(page.getByTestId('nd-final')).toHaveAttribute('data-state', 'STALE');
  await expect(page.getByTestId('nd-final')).toHaveAttribute('data-at', '75000');

  await expect(page.getByTestId('nd-slaac')).toHaveAttribute(
    'data-address',
    '2001:db8:1:0:21a:2bff:fe3c:4d5e',
  );
  await expect(page.getByTestId('nd-dad-destination')).toHaveText('ff02::1:ff3c:4d5e');
  await expect(page.getByTestId('nd-dad')).toHaveAttribute('data-state', 'preferred');
  await page.getByTestId('nd-in-use-yes').click();
  await expect(page.getByTestId('nd-dad')).toHaveAttribute('data-usable', 'false');
  await page.getByTestId('nd-mac-02005e100001').click();
  await expect(page.getByTestId('nd-slaac')).toHaveAttribute(
    'data-address',
    '2001:db8:1::5eff:fe10:1',
  );
});

test('TC-2975: after the reveal and an estimate, stepping to the deletion at 48 s reaches the first challenge; the last probe at 47 s does not', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/ipv6-nd');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('nd-guess-probe-later').click();
  await page.getByTestId('nd-reveal-button').click();

  const first = page.getByTestId('challenge-when-given-up');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-when-given-up-hint')).toHaveCount(0);
  await page.getByTestId('challenge-when-given-up-hint-button').click();
  await expect(page.getByTestId('challenge-when-given-up-hint')).toBeVisible();
  await page.getByTestId('challenge-when-given-up-estimate-input').fill('35');
  await page.getByTestId('challenge-when-given-up-estimate-set').click();

  // Near miss: the third unicast probe, one second before the entry goes.
  await page.getByTestId('nd-step').fill('8');
  await expect(page.getByTestId('nd-state')).toHaveAttribute('data-at', '47000');
  await expect(first).toHaveAttribute('data-reached', 'false');

  await page.getByTestId('nd-step').fill('9');
  await expect(page.getByTestId('nd-state')).toHaveAttribute('data-state', 'NONE');
  await expect(page.getByTestId('nd-state')).toHaveAttribute('data-at', '48000');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-when-given-up-why')).toBeVisible();
  await expect(page.getByTestId('challenge-when-given-up-estimate-result')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});
