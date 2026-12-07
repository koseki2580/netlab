import { expect, test } from './fixtures/harness';

/**
 * TC-980 — the MTU lesson shows path MTU discovery (RFC 1191) as the simulator
 * runs it: a DF ping too big for the tunnel is refused by R1 with the tunnel's
 * MTU, Host A remembers that MTU for Host B, and a DF ping the learner sizes to
 * it (data = MTU − 28) arrives whole.
 */
test.describe('English', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('a DF ping teaches Host A the path MTU, and a packet that size arrives', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/mtu-fragmentation');
    const card = page.getByTestId('mtu-pmtud');
    await expect(card.getByTestId('mtu-pmtud-path-mtu')).toHaveText(
      "Host A's path MTU to Host B: not learned yet",
    );

    await page.getByTestId('mtu-df-toggle').check();
    await page.getByTestId('demo-primary-action').click();

    await expect(card.getByTestId('mtu-pmtud-answer')).toHaveText(
      'R1 answered "fragmentation needed" with MTU 604',
    );
    await expect(card.getByTestId('mtu-pmtud-path-mtu')).toHaveText(
      "Host A's path MTU to Host B: 604 bytes",
    );

    await page.getByTestId('mtu-ping-bytes').fill('576');
    const ping = page.getByTestId('demo-primary-action');
    await expect(ping).toHaveText('ping A → B (576-byte payload)');
    await ping.click();
    const notes = page.getByTestId('mtu-trace-notes');
    await expect(notes).toContainText('Fragments: 0');
    await expect(notes).toContainText('Frag-Needed ICMP: no');
  });
});

test.describe('Japanese', () => {
  test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

  test('the same steps read in Japanese, at a narrower tunnel', async ({ page, demoPage }) => {
    await demoPage.goto('/networking/mtu-fragmentation');
    await page.getByTestId('mtu-tunnel-slider').fill('508');
    await page.getByTestId('mtu-df-toggle').check();
    await page.getByTestId('demo-primary-action').click();

    const card = page.getByTestId('mtu-pmtud');
    await expect(card.getByTestId('mtu-pmtud-answer')).toHaveText(
      'R1 が「fragmentation needed」を MTU 508 付きで返しました',
    );
    await expect(card.getByTestId('mtu-pmtud-path-mtu')).toHaveText(
      'Host A が覚えた Host B への Path MTU: 508 バイト',
    );
    await page.getByTestId('mtu-ping-bytes').fill('480');
    await page.getByTestId('demo-primary-action').click();
    const notes = page.getByTestId('mtu-trace-notes');
    await expect(notes).toContainText('断片の数: 0');
    await expect(notes).toContainText('Frag-Needed の ICMP: なし');
  });
});

test.describe('challenges', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-2881, TC-3035: the challenges show before the first ping; a tunnel MTU of 1228 gets the ping through whole', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/mtu-fragmentation');
    // TC-3035: the goals are there from the start, none reached before a send.
    const first = page.getByTestId('challenge-ping-whole');
    await expect(first).toHaveAttribute('data-reached', 'false');
    await page.getByTestId('demo-primary-action').click();
    await expect(first).toHaveAttribute('data-reached', 'false');
    await expect(page.getByTestId('challenge-ping-whole-hint')).toHaveCount(0);
    await page.getByTestId('challenge-ping-whole-hint-button').click();
    await expect(page.getByTestId('challenge-ping-whole-hint')).toBeVisible();

    await page.getByTestId('mtu-tunnel-slider').fill('1228');
    await page.getByTestId('demo-primary-action').click();
    await expect(first).toHaveAttribute('data-reached', 'true');
    await expect(page.getByTestId('challenge-ping-whole-why')).toContainText(
      'The tunnel MTU is 1228',
    );
    await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
  });
});

test.describe('challenges, sized pings', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-3036: a DF ping of 577 bytes of data, one byte too big, reaches the refused challenge once Host A forgot its path MTU; shrinking to fit then reaches fit-path-mtu', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/mtu-fragmentation');
    await page.getByTestId('mtu-df-toggle').check();
    const bytes = page.getByTestId('mtu-ping-bytes');
    const ping = page.getByTestId('demo-primary-action');
    const refused = page.getByTestId('challenge-refused');
    const fit = page.getByTestId('challenge-fit-path-mtu');

    // The 1200-byte DF ping is refused, but by far more than one byte.
    await ping.click();
    await expect(page.getByTestId('mtu-pmtud-path-mtu')).toHaveText(
      "Host A's path MTU to Host B: 604 bytes",
    );
    await expect(refused).toHaveAttribute('data-reached', 'false');

    // REQ-495: Host A knows path MTU 604 now and refuses 577 itself; forgotten, it goes to R1.
    await bytes.fill('577');
    await ping.click();
    await expect(page.getByTestId('mtu-local-refusal')).toContainText('message too long');
    await expect(refused).toHaveAttribute('data-reached', 'false');
    await page.getByTestId('mtu-forget-path-mtu').click();
    await ping.click();
    await expect(refused).toHaveAttribute('data-reached', 'true');
    await expect(page.getByTestId('challenge-refused-why')).toContainText('605 bytes');

    await expect(fit).toHaveAttribute('data-reached', 'false');
    await bytes.fill('1200');
    await ping.click();
    await page.getByTestId('mtu-shrink-to-fit').click();
    await expect(fit).toHaveAttribute('data-reached', 'true');
    await expect(page.getByTestId('challenge-fit-path-mtu-why')).toContainText(
      'sent 604 bytes (576 of data + 28 of headers)',
    );
    await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '2');
  });
});
