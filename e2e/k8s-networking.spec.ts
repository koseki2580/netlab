import { expect, test } from './fixtures/harness';

/** REQ-447 — Kubernetes networking: ClusterIP DNAT, NodePort under Cluster and Local (TC-2597, TC-2598). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-2597: through the ClusterIP the backend sees the client Pod, and the reply comes from the ClusterIP', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/k8s-networking');
  await expect(page.getByTestId('k8s-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('k8s-reveal')).toHaveCount(0);
  await expect(page.getByTestId('k8s-hops')).toHaveCount(0);
  await page.getByTestId('k8s-guess-cluster-ip').click();
  await page.getByTestId('k8s-reveal-button').click();
  await expect(page.getByTestId('k8s-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('k8s-reveal')).toHaveAttribute('data-backend-sees', '10.244.1.5');
  await expect(page.getByTestId('k8s-reveal')).toHaveAttribute('data-reply-from', '10.96.0.10');
  await expect(page.getByTestId('k8s-hops').locator('tr[data-change="dnat"]')).toHaveCount(1);
});

test('TC-2598: a NodePort on a node with no backend is SNATed under Cluster and dropped under Local', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/k8s-networking');
  await page.getByTestId('k8s-guess-pod').click();
  await page.getByTestId('k8s-reveal-button').click();
  await expect(page.getByTestId('k8s-reveal')).toHaveAttribute('data-right', 'true');

  await expect(page.getByTestId('k8s-cluster-reveal-button')).toBeDisabled();
  await page.getByTestId('k8s-cluster-guess-kept').click();
  await page.getByTestId('k8s-cluster-reveal-button').click();
  await expect(page.getByTestId('k8s-cluster-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('k8s-cluster-reveal')).toHaveAttribute(
    'data-backend-sees',
    '10.0.0.1',
  );
  await expect(page.getByTestId('k8s-cluster-hops')).toHaveAttribute('data-extra-hops', '1');

  await page.getByTestId('k8s-local-guess-kept').click();
  await page.getByTestId('k8s-local-reveal-button').click();
  await expect(page.getByTestId('k8s-local-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('k8s-local-reveal')).toHaveAttribute('data-delivered', 'false');

  await page.getByTestId('k8s-source-203.0.113.9').click();
  await page.getByTestId('k8s-source-check').click();
  await expect(page.getByTestId('k8s-trace')).toHaveAttribute('data-backend-sees', '203.0.113.9');
  await expect(page.getByTestId('k8s-health')).toHaveAttribute('data-status', '200');
  await page.getByTestId('k8s-entry-node-a').click();
  await expect(page.getByTestId('k8s-trace')).toHaveAttribute('data-delivered', 'false');
  await expect(page.getByTestId('k8s-health')).toHaveAttribute('data-status', '503');
  await page.getByTestId('k8s-policy-Cluster').click();
  await expect(page.getByTestId('k8s-trace')).toHaveAttribute('data-backend-sees', '10.0.0.1');
  await expect(page.getByTestId('k8s-health')).toHaveAttribute('data-status', 'none');
});

test('TC-2665: in the explore card, NodePort under Cluster entering node-b reaches the first challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/k8s-networking');
  await page.getByTestId('k8s-guess-pod').click();
  await page.getByTestId('k8s-reveal-button').click();
  await page.getByTestId('k8s-cluster-guess-snat').click();
  await page.getByTestId('k8s-cluster-reveal-button').click();
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('k8s-local-guess-dropped').click();
  await page.getByTestId('k8s-local-reveal-button').click();
  const first = page.getByTestId('challenge-cluster-no-hop');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-cluster-no-hop-hint')).toHaveCount(0);
  await page.getByTestId('challenge-cluster-no-hop-hint-button').click();
  await expect(page.getByTestId('challenge-cluster-no-hop-hint')).toBeVisible();
  await page.getByTestId('k8s-policy-Cluster').click();
  await expect(first).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('k8s-source-10.0.0.2').click();
  await expect(first).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('k8s-source-check').click();
  await expect(page.getByTestId('k8s-trace')).toHaveAttribute('data-extra-hops', '0');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-cluster-no-hop-why')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-2790, TC-2824: without conntrack reverse-NAT the ClusterIP reply comes from 10.244.2.7:8080 and the client answers with a reset; restoring it brings back the reverse hop', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/k8s-networking');
  await page.getByTestId('k8s-guess-pod').click();
  await page.getByTestId('k8s-reveal-button').click();
  const reverse = page.getByTestId('k8s-hops').locator('tr[data-change="reverse"]');
  await expect(reverse).toHaveCount(1);
  await expect(page.getByTestId('rulebreak-k8s-reverse-nat-toggle')).toBeDisabled();
  await page.getByTestId('rulebreak-k8s-reverse-nat-guess-works').click();
  await page.getByTestId('rulebreak-k8s-reverse-nat-toggle').click();
  await expect(page.getByTestId('rulebreak-k8s-reverse-nat-result')).toHaveAttribute(
    'data-right',
    'false',
  );
  await expect(page.getByTestId('rulebreak-k8s-reverse-nat-with')).toContainText('10.96.0.10:80');
  await expect(page.getByTestId('rulebreak-k8s-reverse-nat-without')).toContainText(
    '10.244.2.7:8080',
  );
  await expect(page.getByTestId('rulebreak-k8s-reverse-nat-protects')).toContainText(
    '10.96.0.10:80',
  );
  await expect(reverse).toHaveCount(0);
  await expect(page.getByTestId('k8s-reveal')).toHaveAttribute('data-reply-from', '10.96.0.10');
  // The hop table is on screen, labelled as rule-off, and ends with the client's reset.
  await expect(page.getByTestId('k8s-hops')).toBeInViewport();
  await expect(page.getByTestId('k8s-hops')).toHaveAttribute('data-rule', 'off');
  await expect(page.getByTestId('k8s-hops-broken-note')).toContainText('規則なし');
  await expect(page.getByTestId('k8s-hops-rst')).toContainText('どの接続にも当てはまらない → RST');
  await expect(page.getByTestId('k8s-reveal')).toContainText(
    '（規則なしのいまは 10.244.2.7:8080 から届きます）',
  );
  await page.getByTestId('rulebreak-k8s-reverse-nat-toggle').click();
  await expect(page.getByTestId('rulebreak-k8s-reverse-nat-result')).toHaveCount(0);
  await expect(reverse).toHaveCount(1);
  await expect(page.getByTestId('k8s-hops-rst')).toHaveCount(0);
  await expect(page.getByTestId('k8s-hops-broken-note')).toHaveCount(0);
  await expect(page.getByTestId('k8s-reveal')).not.toContainText('規則なしのいまは');
});

test('TC-3753: a NodePort path in the explore card shows its trace only after a locked source prediction, so trying each source cannot reach the challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/k8s-networking');
  await page.getByTestId('k8s-guess-pod').click();
  await page.getByTestId('k8s-reveal-button').click();
  await page.getByTestId('k8s-cluster-guess-snat').click();
  await page.getByTestId('k8s-cluster-reveal-button').click();
  await page.getByTestId('k8s-local-guess-dropped').click();
  await page.getByTestId('k8s-local-reveal-button').click();
  // node-b under Local was never asked: nothing about it shows before a prediction.
  await expect(page.getByTestId('k8s-trace')).toHaveCount(0);
  await expect(page.getByTestId('k8s-source-check')).toBeDisabled();
  await page.getByTestId('k8s-source-203.0.113.9').click();
  await page.getByTestId('k8s-source-check').click();
  await expect(page.getByTestId('k8s-trace')).toHaveAttribute('data-backend-sees', '203.0.113.9');
  await expect(page.getByTestId('k8s-source-verdict')).toHaveAttribute('data-right', 'true');
  // Cluster from node-b: a wrong prediction is locked, and the right address cannot be picked after.
  await page.getByTestId('k8s-policy-Cluster').click();
  await expect(page.getByTestId('k8s-trace')).toHaveCount(0);
  await page.getByTestId('k8s-source-203.0.113.9').click();
  await page.getByTestId('k8s-source-check').click();
  await expect(page.getByTestId('k8s-source-verdict')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('k8s-source-10.0.0.2')).toBeDisabled();
  await expect(page.getByTestId('challenge-cluster-no-hop')).toHaveAttribute(
    'data-reached',
    'false',
  );
  // node-a under Cluster was answered in the second question: its trace shows at once.
  await page.getByTestId('k8s-entry-node-a').click();
  await expect(page.getByTestId('k8s-trace')).toHaveAttribute('data-backend-sees', '10.0.0.1');
});

/** REQ-789 — a locked prediction is still locked after the page is reloaded (TC-3861). */
test('TC-3861: after a reload the first answer stays shown and cannot be predicted again', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/k8s-networking');
  await page.getByTestId('k8s-guess-cluster-ip').click();
  await page.getByTestId('k8s-reveal-button').click();
  await expect(page.getByTestId('k8s-reveal')).toHaveAttribute('data-right', 'false');
  await page.reload();
  await expect(page.getByTestId('k8s-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('k8s-reveal-button')).toHaveCount(0);
  await expect(page.getByTestId('k8s-guess-pod')).toBeDisabled();
  await expect(page.getByTestId('k8s-guess-cluster-ip')).toHaveAttribute('aria-checked', 'true');
});
