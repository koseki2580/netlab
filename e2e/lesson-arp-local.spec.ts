import { expect, test } from './fixtures/harness';

/** TC-1402 — the ARP lesson's same-network scene, opened from its address. */
test.describe('English', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('on one network the Client asks for the Printer itself', async ({ page, demoPage }) => {
    await demoPage.goto('/networking/arp?scene=local');
    await expect(page.getByTestId('arp-scene-local')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('arp-local-note')).toContainText(
      'Which of the two does the Client ask for?',
    );
    await page.getByTestId('demo-primary-action').click();
    const timeline = page.getByTestId('lesson-trace-timeline');
    await expect(timeline).toContainText('10.0.0.20');
    await expect(timeline).not.toContainText('who has 10.0.0.1?');
  });

  test('the scene buttons switch between the two', async ({ page, demoPage }) => {
    await demoPage.goto('/networking/arp');
    await expect(page.getByTestId('arp-who-asks')).toBeVisible();
    await page.getByTestId('arp-scene-local').click();
    await expect(page.getByTestId('arp-local-note')).toBeVisible();
    await page.getByTestId('arp-scene-routed').click();
    await expect(page.getByTestId('arp-who-asks')).toBeVisible();
  });
});

test.describe('Japanese', () => {
  test.use({ appLocale: 'ja', viewportPreset: 'phone' });

  test('reads in Japanese on a phone', async ({ page, demoPage }) => {
    await demoPage.goto('/networking/arp?fromExam=6&scene=local');
    await expect(page.getByTestId('arp-local-note')).toContainText(
      'Client はどちらを聞くでしょうか？',
    );
  });
});

/** REQ-449 — the first challenge is reached by what the engine did: a send that asked nothing. */
test.describe('challenges', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-2796: after the first send, sending again with the tables kept reaches the first challenge', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/arp');
    const first = page.getByTestId('challenge-no-question');
    await page.getByTestId('demo-primary-action').click();
    await expect(first).toHaveAttribute('data-reached', 'false');
    await expect(page.getByTestId('challenge-no-question-hint')).toHaveCount(0);
    await page.getByTestId('challenge-no-question-hint-button').click();
    await expect(page.getByTestId('challenge-no-question-hint')).toBeVisible();
    // Sending again from scratch still asks.
    await page.getByTestId('demo-primary-action').click();
    await expect(first).toHaveAttribute('data-reached', 'false');
    // The second send is predicted first (REQ-595).
    await page.getByTestId('arp-send-again').click();
    await page.getByTestId('arp-predict-no').click();
    await expect(first).toHaveAttribute('data-reached', 'true');
    await expect(page.getByTestId('challenge-no-question-why')).toContainText(
      '10.0.0.1 → 00:00:00:01:00:00',
    );
    await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
  });
});

/** REQ-449 — the goals are on screen before anything is sent, and the page does not spell out their answers. */
test.describe('challenges before the first send', () => {
  test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

  test('TC-3057: the ARP challenge card shows its goals at once, none reached, and the notes describe the buttons only', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/arp');
    await expect(page.getByTestId('challenges')).toBeVisible();
    await expect(page.getByTestId('challenge-no-question')).toHaveAttribute(
      'data-reached',
      'false',
    );
    await expect(page.getByTestId('challenge-ask-target')).toHaveAttribute('data-reached', 'false');
    await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '0');

    await page.getByTestId('demo-primary-action').click();
    const note = page.getByTestId('arp-remember-note');
    await expect(note).toContainText('送る前にすべての機器の ARP テーブルを空にする');
    await expect(note).not.toContainText('聞き直しません');

    await page.getByTestId('arp-scene-local').click();
    await expect(page.getByTestId('arp-local-note')).not.toContainText(
      'Printer そのものを聞きます',
    );
  });
});
