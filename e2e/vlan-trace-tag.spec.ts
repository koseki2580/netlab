import { expect, test } from './fixtures/harness';
import type { Page } from '@playwright/test';
import { SEL } from './selectors';

/**
 * TC-3214..TC-3216 — the VLAN lesson's timeline and hop details can be read,
 * show the 802.1Q tag a frame left with, and a goal counts only after the
 * learner's own send (REQ-490..492).
 */
const ID = SEL.vlanLesson;

async function sendA1B1(page: Page) {
  await page.getByTestId(ID.sendA1B1).click();
  await expect(page.getByTestId(ID.result)).not.toContainText('nothing sent yet');
}

/** Scroll a region into view and return its on-screen height. */
async function shownHeight(page: Page, testId: string): Promise<number> {
  const region = page.getByTestId(testId);
  await region.scrollIntoViewIfNeeded();
  await expect(region).toBeInViewport();
  return (await region.boundingBox())?.height ?? 0;
}

for (const size of [
  { width: 1400, height: 1000 },
  { width: 1920, height: 1080 },
]) {
  test.describe(`at ${size.width}×${size.height}`, () => {
    test.use({ viewport: size });

    test('TC-3214: the timeline and hop details are readable; the trunk row is tagged VLAN 10, A1 untagged', async ({
      page,
      demoPage,
    }) => {
      await demoPage.goto('/networking/vlan');
      await sendA1B1(page);
      await expect(page.getByTestId(ID.result)).toContainText('DELIVERED');

      expect(await shownHeight(page, ID.traceLog)).toBeGreaterThanOrEqual(240);

      const rows = page.getByTestId(ID.hop);
      const tagged = rows.filter({ has: page.getByTestId(ID.tagChip) });
      await expect(tagged).toHaveCount(2);
      await expect(tagged.first().getByTestId(ID.tagChip)).toHaveText('tag 10');
      await expect(tagged.nth(1).getByTestId(ID.tagChip)).toHaveText('tag 20');

      await tagged.first().click();
      const inspector = page.getByTestId(ID.hopInspector);
      expect(await shownHeight(page, ID.hopInspector)).toBeGreaterThanOrEqual(240);
      await expect(inspector).toContainText('fa0/24');
      await expect(inspector).toContainText('802.1Q tag');
      await expect(inspector).toContainText('VLAN 10');

      await rows.filter({ hasText: 'A1' }).and(page.locator('[data-event="forward"]')).click();
      await expect(inspector).toContainText('untagged');
      await expect(inspector).not.toContainText('VLAN 10');
    });
  });
}

test.describe('in Japanese', () => {
  test.use({ viewportPreset: 'desktop', appLocale: 'ja' });

  test('TC-3215: the trunk row reads タグ 10 and the hop details 802.1Q タグ VLAN 10', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/vlan');
    await sendA1B1(page);
    const tagged = page.getByTestId(ID.hop).filter({ has: page.getByTestId(ID.tagChip) });
    await expect(tagged.first().getByTestId(ID.tagChip)).toHaveText('タグ 10');
    await tagged.first().click();
    const inspector = page.getByTestId(ID.hopInspector);
    await inspector.scrollIntoViewIfNeeded();
    await expect(inspector).toContainText('802.1Q タグ');
    await expect(inspector).toContainText('VLAN 10');
  });
});

test.describe('goals', () => {
  test.use({ viewportPreset: 'desktop' });

  test('TC-3216: breaking the trunk alone does not reach no-answer; the next A1 → B1 does', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/vlan');
    const goal = page.getByTestId(ID.noAnswer);
    await sendA1B1(page);
    await page.getByTestId(ID.breakTrunk).click();
    // The re-sent packet is shown dropped, but the learner did not send it.
    await expect(page.getByTestId(ID.result)).toContainText('DROPPED');
    await expect(goal).toHaveAttribute('data-reached', 'false');
    await page.getByTestId(ID.sendA1B1).click();
    await expect(goal).toHaveAttribute('data-reached', 'true');
  });
});
