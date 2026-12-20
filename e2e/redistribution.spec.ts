import { expect, test } from './fixtures/harness';

/** REQ-405 — route redistribution: predict AD, predict R2's path, apply a fix (TC-2096..TC-2097). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-2096: the static route wins on AD, and removing it hands the route to the cheaper OSPF path', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/redistribution');
  await expect(page.getByTestId('redist-ad-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('redist-ad-table')).toHaveCount(0);
  await page.getByTestId('redist-ad-guess-rip-r9').click();
  await page.getByTestId('redist-ad-reveal-button').click();
  await expect(page.getByTestId('redist-ad-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('redist-ad-chosen')).toHaveAttribute('data-chosen', 'static');
  await page.getByTestId('redist-source-static').click();
  await expect(page.getByTestId('redist-ad-chosen')).toHaveAttribute('data-chosen', 'ospf-r8');
});

test('TC-2097: without a fix R2 goes the long way through OSPF; tags and a filter make it go direct', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/redistribution');
  await expect(page.getByTestId('redist-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('redist-tables')).toHaveCount(0);
  await page.getByTestId('redist-guess-direct').click();
  await page.getByTestId('redist-reveal-button').click();
  await expect(page.getByTestId('redist-reveal')).toHaveAttribute('data-right', 'false');
  const path = page.getByTestId('redist-path');
  await expect(path).toHaveAttribute('data-path', 'R2-O2-O1-R1-RA');
  await expect(path).toHaveAttribute('data-hops', '4');
  await expect(page.getByTestId('redist-row-R2-ospf')).toHaveAttribute('data-installed', 'true');
  await expect(page.getByTestId('redist-row-R2-rip')).toHaveAttribute('data-installed', 'false');
  await page.getByTestId('redist-fix-tag').click();
  await page.getByTestId('redist-fixguess-path-direct').click();
  await page.getByTestId('redist-fixguess-reason-tag').click();
  await page.getByTestId('redist-fix-apply').click();
  await expect(path).toHaveAttribute('data-path', 'R2-RA');
  await expect(path).toHaveAttribute('data-hops', '1');
  await expect(page.getByTestId('redist-row-R2-rip')).toHaveAttribute('data-installed', 'true');
  await page.getByTestId('redist-fix-distance').click();
  await page.getByTestId('redist-fixguess-path-direct').click();
  await page.getByTestId('redist-fixguess-reason-ad').click();
  await page.getByTestId('redist-fix-apply').click();
  await expect(page.getByTestId('redist-row-R2-ospf')).toHaveAttribute('data-ad', '125');
  await expect(path).toHaveAttribute('data-hops', '1');
});

test('TC-2967: after both reveals, turning off the static route and R8 reaches the first challenge and the static route alone does not', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/redistribution');
  await page.getByTestId('redist-ad-guess-static').click();
  await page.getByTestId('redist-ad-reveal-button').click();
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('redist-guess-direct').click();
  await page.getByTestId('redist-reveal-button').click();
  const first = page.getByTestId('challenge-via-r7');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-via-r7-hint')).toHaveCount(0);
  await page.getByTestId('challenge-via-r7-hint-button').click();
  await expect(page.getByTestId('challenge-via-r7-hint')).toBeVisible();
  await page.getByTestId('redist-source-static').click();
  await expect(page.getByTestId('redist-ad-chosen')).toHaveAttribute('data-chosen', 'ospf-r8');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('redist-source-ospf-r8').click();
  await expect(page.getByTestId('redist-ad-chosen')).toHaveAttribute('data-chosen', 'ospf-r7');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-via-r7-why')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-2997: redistributing every heard route makes R2 and O2 point at each other; restoring brings back the learner’s fix', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/redistribution');
  await page.getByTestId('redist-guess-direct').click();
  await page.getByTestId('redist-reveal-button').click();
  // The learner's own fix, which comes back after the rule is restored.
  await page.getByTestId('redist-fix-tag').click();
  await page.getByTestId('redist-fixguess-path-direct').click();
  await page.getByTestId('redist-fixguess-reason-tag').click();
  await page.getByTestId('redist-fix-apply').click();
  const id = 'rulebreak-redistribution-installed-only';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-short`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-with`)).toContainText('4 ホップ');
  await expect(page.getByTestId(`${id}-without`)).toContainText('4 台（R1、R2、O1、O2）がループ');
  await expect(page.getByTestId(`${id}-protects`)).toContainText('4 台がループする');
  // The view the rule changes: no fix, R2's packet loops, labelled.
  await expect(page.getByTestId('redist-tables')).toHaveAttribute('data-broken', 'true');
  await expect(page.getByTestId('redist-rule-off')).toContainText('規則なし');
  const path = page.getByTestId('redist-path');
  await expect(path).toHaveAttribute('data-fix', 'none');
  await expect(path).toHaveAttribute('data-loop', 'true');
  await expect(path).toHaveAttribute('data-path', 'R2-O2-R2');
  await expect(path).toContainText('ループ');
  await expect(page.getByTestId('redist-fix-none')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('redist-fix-tag')).toBeDisabled();
  await expect(page.getByTestId('redist-fix-distance')).toBeDisabled();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('redist-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('redist-fix-tag')).toHaveAttribute('aria-selected', 'true');
  await expect(path).toHaveAttribute('data-fix', 'tag');
  await expect(path).toHaveAttribute('data-hops', '1');
  await expect(path).toHaveAttribute('data-loop', 'false');
});

test('TC-3755: a fix shows R2’s path and tables only after a locked prediction, and a wrong one cannot reach the challenge by trying again', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/redistribution');
  await page.getByTestId('redist-ad-guess-static').click();
  await page.getByTestId('redist-ad-reveal-button').click();
  await page.getByTestId('redist-guess-long').click();
  await page.getByTestId('redist-reveal-button').click();
  await page.getByTestId('redist-fix-tag').click();
  await expect(page.getByTestId('redist-path')).toHaveCount(0);
  await expect(page.getByTestId('redist-fix-apply')).toBeDisabled();
  await page.getByTestId('redist-fixguess-path-direct').click();
  await page.getByTestId('redist-fixguess-reason-ad').click();
  await page.getByTestId('redist-fix-apply').click();
  await expect(page.getByTestId('redist-fix-verdict')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('redist-path')).toHaveAttribute('data-hops', '1');
  await expect(page.getByTestId('redist-fixguess-reason-tag')).toBeDisabled();
  await expect(page.getByTestId('challenge-direct-keeping-ad')).toHaveAttribute(
    'data-reached',
    'false',
  );
  // Switching away and back keeps the locked prediction.
  await page.getByTestId('redist-fix-none').click();
  await page.getByTestId('redist-fix-tag').click();
  await expect(page.getByTestId('redist-fix-verdict')).toHaveAttribute('data-right', 'false');
});

/** REQ-790 — a locked prediction is still locked after the page is reloaded (TC-3863). */
test('TC-3863: after a reload the AD answer stays shown and cannot be predicted again', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/redistribution');
  await page.getByTestId('redist-ad-guess-rip-r9').click();
  await page.getByTestId('redist-ad-reveal-button').click();
  await expect(page.getByTestId('redist-ad-reveal')).toHaveAttribute('data-right', 'false');
  await page.reload();
  await expect(page.getByTestId('redist-ad-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('redist-ad-reveal-button')).toHaveCount(0);
  await expect(page.getByTestId('redist-ad-guess-static')).toBeDisabled();
  await expect(page.getByTestId('redist-ad-guess-rip-r9')).toHaveAttribute('aria-checked', 'true');
});
