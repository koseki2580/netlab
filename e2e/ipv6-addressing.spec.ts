import { expect, test } from './fixtures/harness';

/** REQ-430 — IPv6 addresses: predict the RFC 5952 spelling, then the 4th LAN's /64 (TC-2417, TC-2418). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-2417: the first of two equal zero runs is compressed, and typed addresses are classified', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/ipv6-addressing');
  await expect(page.getByTestId('ipv6a-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('ipv6a-explorer')).toHaveCount(0);
  await page.getByTestId('ipv6a-guess-last').click();
  await page.getByTestId('ipv6a-reveal-button').click();
  await expect(page.getByTestId('ipv6a-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('ipv6a-reveal')).toHaveAttribute(
    'data-canonical',
    '2001:db8::1:0:0:1',
  );
  await expect(page.getByTestId('ipv6a-explore')).toHaveAttribute(
    'data-canonical',
    'fe80::abc:0:0:1',
  );
  await expect(page.getByTestId('ipv6a-explore')).toHaveAttribute('data-kind', 'link-local');
  await page.getByTestId('ipv6a-input').fill('FD12:3456:789A:0001:0000:0000:0000:0001');
  await expect(page.getByTestId('ipv6a-explore')).toHaveAttribute(
    'data-canonical',
    'fd12:3456:789a:1::1',
  );
  await expect(page.getByTestId('ipv6a-explore')).toHaveAttribute('data-kind', 'ula');
  await page.getByTestId('ipv6a-input').fill('2001:db8::1::1');
  await expect(page.getByTestId('ipv6a-explore')).toHaveAttribute('data-valid', 'false');
});

test('TC-2418: LAN 4 of a /56 gets subnet ID 03, and the prefix length sets how many LANs fit', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/ipv6-addressing');
  await expect(page.getByTestId('ipv6a-pd-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('ipv6a-pd-plan')).toHaveCount(0);
  await page.getByTestId('ipv6a-pd-guess-s5604').click();
  await page.getByTestId('ipv6a-pd-reveal-button').click();
  await expect(page.getByTestId('ipv6a-pd-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('ipv6a-pd-reveal')).toHaveAttribute(
    'data-prefix',
    '2001:db8:1234:5603::/64',
  );
  await expect(page.getByTestId('ipv6a-pd-result')).toHaveAttribute('data-count', '256');
  await page.getByTestId('ipv6a-pd-lan').fill('11');
  await expect(page.getByTestId('ipv6a-pd-result')).toHaveAttribute(
    'data-prefix',
    '2001:db8:1234:560a::/64',
  );
  await page.getByTestId('ipv6a-pd-length-60').click();
  await expect(page.getByTestId('ipv6a-pd-result')).toHaveAttribute('data-count', '16');
  await expect(page.getByTestId('ipv6a-pd-result')).toHaveAttribute(
    'data-prefix',
    '2001:db8:1234:567a::/64',
  );
});

test('TC-2651: giving a LAN the prefix …:5610::/64 is reached by choosing LAN 17, the subnet ID 0x10', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/ipv6-addressing');
  await page.getByTestId('ipv6a-pd-guess-s5603').click();
  await page.getByTestId('ipv6a-pd-reveal-button').click();
  const challenge = page.getByTestId('challenge-subnet-10');
  await expect(challenge).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-subnet-10-hint')).toHaveCount(0);
  await page.getByTestId('challenge-subnet-10-hint-button').click();
  await expect(page.getByTestId('challenge-subnet-10-hint')).toBeVisible();
  await page.getByTestId('ipv6a-pd-lan').fill('17');
  await expect(page.getByTestId('ipv6a-pd-result')).toHaveAttribute(
    'data-prefix',
    '2001:db8:1234:5610::/64',
  );
  await expect(challenge).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-subnet-10-why')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-2864: with “::” allowed twice, 2001:db8::1::1 reads as 3 addresses in the explorer, which is locked and labelled; restoring brings back the learner’s own address', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/ipv6-addressing');
  await page.getByTestId('ipv6a-guess-first').click();
  await page.getByTestId('ipv6a-reveal-button').click();
  await page.getByTestId('ipv6a-input').fill('2400:1::1');
  const explore = page.getByTestId('ipv6a-explore');
  await expect(explore).toHaveAttribute('data-canonical', '2400:1::1');
  const id = 'rulebreak-ipv6-addressing-one-double-colon';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-one`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-with`)).toContainText('受け付けません');
  await expect(page.getByTestId(`${id}-without`)).toContainText('3 つの異なるアドレス');
  await expect(page.getByTestId(`${id}-protects`)).toContainText('3 台');
  await expect(explore).toHaveAttribute('data-broken', 'true');
  await expect(explore).toHaveAttribute('data-readings', '3');
  await expect(page.getByTestId('ipv6a-rule-off')).toContainText('規則なし');
  await expect(page.getByTestId('ipv6a-reading-1')).toContainText('2001:db8:0:1::1');
  await expect(page.getByTestId('ipv6a-reading-2')).toContainText('2001:db8::1:0:0:1');
  await expect(page.getByTestId('ipv6a-reading-3')).toContainText('2001:db8::1:0:1');
  await expect(page.getByTestId('ipv6a-input')).toBeDisabled();
  await expect(page.getByTestId('ipv6a-input')).toHaveValue('2001:db8::1::1');
  await expect(page.getByTestId('ipv6a-example-::1')).toBeDisabled();
  await page.getByTestId(`${id}-show`).click();
  await expect(explore).toBeInViewport();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('ipv6a-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('ipv6a-input')).toBeEnabled();
  await expect(page.getByTestId('ipv6a-input')).toHaveValue('2400:1::1');
  await expect(explore).toHaveAttribute('data-canonical', '2400:1::1');
});
