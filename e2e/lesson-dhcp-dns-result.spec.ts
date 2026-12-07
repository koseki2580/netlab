import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

/**
 * TC-199 — the DHCP/DNS lesson says what each run did, in words.
 *
 * Learners in a trial answered the DNS question only by opening the client's
 * details and finding its cache; the lesson had no explanation and no result
 * beside its buttons. It now explains both services and states each outcome.
 */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('running DHCP and then DNS states the address given and the name resolved', async ({
  page,
  demoPage,
  lessonPage,
}) => {
  await demoPage.goto('/services/dhcp-dns');
  await expect(page.getByTestId(SEL.lesson.brief)).toBeVisible();
  const lesson = lessonPage.using({ position: page.getByTestId('step-exchange-position') });

  // Each result once its message has arrived on screen (REQ-476).
  await page.getByTestId('dhcp-run').click();
  await lesson.stepToEnd();
  await expect(page.getByTestId('dhcp-result'), 'the lease is stated').toContainText(
    /\d+\.\d+\.\d+\.\d+/,
  );

  await page.getByTestId('dns-run').click();
  await lesson.stepToEnd();
  const dns = page.getByTestId('dns-result');
  await expect(dns, 'the name and the address it became').toContainText('web.example.com');
  await expect(dns).toContainText('192.168.1.10');
});

/** REQ-449 — the challenge is reached by what the engine did: a fetch with no DNS message. */
test.describe('challenges', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-2901: a second lookup answered from the cache reaches the challenge', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/services/dhcp-dns');
    // The goals show from the start, none reached before a press.
    const first = page.getByTestId('challenge-from-cache');
    await expect(first).toHaveAttribute('data-reached', 'false');
    await page.getByTestId('dhcp-run').click();
    await expect(first).toHaveAttribute('data-reached', 'false');
    await expect(page.getByTestId('challenge-from-cache-hint')).toHaveCount(0);
    await page.getByTestId('challenge-from-cache-hint-button').click();
    await expect(page.getByTestId('challenge-from-cache-hint')).toBeVisible();
    // The first lookup asks DNS.
    await page.getByTestId('dns-run').click();
    await expect(page.getByTestId('fetch-story-lookup')).toContainText('DNS QUERY');
    await expect(first).toHaveAttribute('data-reached', 'false');
    await page.getByTestId('dns-run').click();
    await expect(first).toHaveAttribute('data-reached', 'true');
    await expect(page.getByTestId('challenge-from-cache-why')).toContainText(
      'web.example.com → 192.168.1.10',
    );
    await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
  });

  test('TC-3078: right after ①, asking for the page by its address sends no DNS and reaches no-lookup-at-all', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/services/dhcp-dns');
    const goal = page.getByTestId('challenge-no-lookup-at-all');
    await expect(goal).toHaveAttribute('data-reached', 'false');
    await page.getByTestId('challenge-no-lookup-at-all-hint-button').click();
    await expect(page.getByTestId('challenge-no-lookup-at-all-hint')).toBeVisible();
    await page.getByTestId('dhcp-run').click();
    await page.getByTestId('fetch-by').selectOption('address');
    await page.getByTestId('dns-run').click();
    await expect(page.getByTestId('fetch-story-lookup')).toContainText('No name was used');
    await expect(goal).toHaveAttribute('data-reached', 'true');
    await expect(page.getByTestId('challenge-no-lookup-at-all-why')).toContainText(
      'straight to 192.168.1.10',
    );
  });
});
