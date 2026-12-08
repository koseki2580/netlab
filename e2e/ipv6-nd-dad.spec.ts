import { expect, test } from './fixtures/harness';

/** REQ-535 — the learner causes the duplicate: node C answers DAD only for the address it holds (TC-3302). */
test.use({ appLocale: 'en', viewportPreset: 'desktop' });

test('TC-3302: node C answers the duplicate check only when the picked MAC builds its address', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/ipv6-nd');
  await page.getByTestId('nd-guess-probe-later').click();
  await page.getByTestId('nd-reveal-button').click();

  const card = page.getByTestId('nd-dad-card');
  await expect(page.getByTestId('nd-node-c')).toContainText(
    'Node C: 2001:db8:1:0:3e22:fbff:fe7a:19c',
  );
  await expect(card.getByRole('tab')).toHaveCount(0);
  await expect(card.getByTestId(/^nd-in-use-/)).toHaveCount(0);

  // The opening MAC builds an address nobody holds: the probe goes unanswered.
  await expect(page.getByTestId('nd-dad-step-0')).toContainText(
    'Neighbor Solicitation from :: to ff02::1:ff3c:4d5e',
  );
  await expect(page.getByTestId('nd-dad-step-1')).toContainText('No answer within 1 s');
  await expect(page.getByTestId('nd-dad')).toHaveAttribute('data-state', 'preferred');
  const third = page.getByTestId('challenge-duplicate-at-group');
  await expect(third).toHaveAttribute('data-reached', 'false');

  await page.getByTestId('nd-mac-3c22fb7a019c').click();
  await expect(page.getByTestId('nd-dad-step-0')).toContainText(
    'Neighbor Solicitation from :: to ff02::1:ff7a:19c',
  );
  await expect(page.getByTestId('nd-dad-step-1')).toContainText(
    'Node C holds 2001:db8:1:0:3e22:fbff:fe7a:19c and answers with a Neighbor Advertisement to ff02::1',
  );
  await expect(page.getByTestId('nd-dad')).toHaveAttribute('data-state', 'duplicate');
  await expect(page.getByTestId('nd-dad')).toContainText('marked duplicate');
  await expect(third).toHaveAttribute('data-reached', 'true');
});
