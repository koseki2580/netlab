import { expect, test, VIEWPORTS } from './fixtures/harness';
import { runHandshake } from './pages/tcpHandshake';
import type { LessonPage } from './pages/LessonPage';
import { SEL } from './selectors';
import { showStpElection } from './stpElection';

/**
 * TC-700..TC-712 — what a lesson's panels say agrees with what is on screen.
 *
 * Learner testers found panels that showed the end of an exchange while the
 * step was at its start, labels that did not follow a failover, a brief that
 * contradicted the default screen, numbers side by side with no labels, lines
 * left over from a run the lesson had already thrown away, and two lessons
 * with nothing to read.
 */
const ID = {
  arpSend: 'demo-primary-action',
  step: 'demo-step-action',
  arpRouter: 'arp-table-router-1',
  arpChange: 'arp-change',
  dhcpRun: 'dhcp-run',
  dhcpNext: 'demo-primary-action',
  dhcpNow: 'dhcp-client-now',
  dhcpDetailsHint: 'dhcp-details-hint',
  haFail: 'ha-fail-gateway',
  mplsLdp: 'mpls-ldp-brief',
  mplsPhp: 'mpls-php-disable',
  tcpConnect: 'tcp-connect',
  tcpMore: 'tcp-more-detail',
  tcpTtl: 'tcp-ttl-note',
  tcpSeq: 'tcp-seq-note',
  stpPingBc: 'stp-ping-bc',
  stpPriorityB: 'stp-priority-switch-b',
  stpLastFlow: 'stp-last-flow',
  stpPath: 'stp-trace-path',
  ospfProbe: 'ospf-send-probe',
  ospfFail: 'ospf-fail-link',
  ospfCurrent: 'ospf-route-current',
  ospfPrevious: 'ospf-route-previous',
  vlanDefinitions: 'vlan-definitions',
  vlanResult: 'vlan-latest-result',
  vlanSendAb: 'vlan-send-a1-b1',
  vlanBreak: 'vlan-break-trunk',
  vlanDrop: 'vlan-drop-words',
  subnetDrill: 'subnet-drill',
  brief: 'lesson-brief',
  traceChip: 'trace-selector-chip',
} as const;

test.use({ viewportPreset: 'desktop' });

async function press(lesson: LessonPage, times: number) {
  for (let i = 0; i < times; i += 1) await lesson.stepOnce();
}

test('TC-700: the ARP tables follow the step', async ({ page, demoPage, lessonPage }) => {
  await demoPage.goto('/networking/arp');
  await page.getByTestId(ID.arpSend).click();
  const router = page.getByTestId(ID.arpRouter);
  await expect(router).toBeVisible();
  // No step shown: the table is what the whole send left (REQ-454).
  await expect(router).toContainText('203.0.113.10');

  // Steps 1-4: the Client creates the ping, asks for the Router, hears the
  // answer and sends; step 5 is the Router's question for the Server.
  const lesson = lessonPage.using({ next: page.getByTestId(ID.step) });
  await press(lesson, 5);
  await expect(router).not.toContainText('203.0.113.10');
  await expect(page.getByTestId(ID.arpChange)).not.toContainText('203.0.113.1 ');

  // Step 6 is the Server's answer: now the Router knows it.
  await press(lesson, 1);
  await expect(router).toContainText('203.0.113.10');
  await expect(page.getByTestId(ID.arpChange)).toContainText('203.0.113.10');
});

test('TC-702: the DHCP client state follows the step', async ({ page, demoPage, lessonPage }) => {
  await demoPage.goto('/services/dhcp-dns');
  await page.getByTestId(ID.dhcpRun).click();
  const now = page.getByTestId(ID.dhcpNow);
  await expect(now).toContainText('DISCOVER');
  await expect(now).not.toContainText('BOUND');
  await expect(page.getByTestId(ID.dhcpDetailsHint)).toContainText('end');

  // DISCOVER, OFFER, REQUEST each take a few hops; walk until the ACK.
  const lesson = lessonPage.using({ next: page.getByTestId(ID.dhcpNext) });
  await lesson.stepUntil(async () => ((await now.textContent()) ?? '').includes('BOUND'));
  await expect(now).toContainText('BOUND');
  await expect(now).toContainText('192.168.1.10');
});

test('TC-703: the HA canvas labels follow a failover', async ({ page, demoPage }) => {
  await demoPage.goto('/networking/ha');
  const nodes = page.getByTestId(SEL.canvas.node);
  await expect(nodes.first()).toBeVisible();
  await expect(nodes).toContainText(['R1 master', 'R2 backup']);

  await page.getByTestId('ha-guess-gap-three').click();
  await page.getByTestId('ha-send').click();
  // R2 waits for its Master Down timer, about 3.6 s (REQ-643).
  await expect(nodes).toContainText(['R1 down', 'R2 master'], { timeout: 15_000 });

  await expect(page.getByTestId(ID.haFail)).toBeEnabled();
  await page.getByTestId(ID.haFail).click();
  await expect(nodes).toContainText(['R1 master', 'R2 backup'], { timeout: 15_000 });
});

test('TC-704: the MPLS brief agrees with PHP on and off', async ({ page, demoPage }) => {
  await demoPage.goto('/networking/tunneling/mpls-l3vpn');
  await expect(page.getByTestId(ID.mplsLdp)).toContainText('Label 3 (implicit null)');
  await expect(page.getByTestId(ID.mplsLdp)).not.toContainText('always swaps');
  const send = async () => {
    await page.getByTestId('mpls-guess-stack-24010').click();
    await page.getByTestId('mpls-send').click();
  };
  await send();
  await expect(page.getByTestId('mpls-verdict')).toContainText('P removed 16001', {
    timeout: 15_000,
  });

  await page.getByTestId(ID.mplsPhp).click();
  await send();
  await expect(page.getByTestId('mpls-verdict')).toContainText('P put that in place of 16001', {
    timeout: 15_000,
  });
});

test('TC-705, TC-706: the TCP lesson labels its two TTLs and its two sequence numbers', async ({
  page,
  demoPage,
  lessonPage,
}) => {
  await demoPage.goto('/simulation/tcp-handshake');
  await page.getByTestId(ID.tcpConnect).click();
  // The hop-by-hop controls appear once the handshake has been watched (REQ-613);
  // ① replays the SYN, and starting it over leaves it to be stepped.
  await runHandshake(page);
  await page.getByTestId('tcp-jump-1').click();
  await page.getByTestId('step-controls').locator('button').filter({ hasText: '⟳' }).click();
  await page.getByTestId(ID.tcpMore).click();

  // Create, the Client's question and the Router's answer, the Client sends,
  // the Router's question and the Server's answer, then the Router forwards.
  await press(lessonPage, 7);
  const ttl = page.getByTestId(ID.tcpTtl);
  await expect(ttl).toContainText('64');
  await expect(ttl).toContainText('63');
  await expect(ttl).toContainText('Router');

  // The numbers are explained once the ACK is on screen again: ③ replays it.
  await page.getByTestId('tcp-jump-3').click();
  const seq = page.getByTestId(ID.tcpSeq);
  await expect(seq).toContainText('SYN');
  await expect(seq).toContainText('+ 1');
});

test('TC-707: a priority change clears the STP flow line with its trace', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/stp');
  await showStpElection(page);
  await page.getByTestId(ID.stpPingBc).click();
  await expect(page.getByTestId(ID.stpLastFlow)).toContainText('B → C');

  await page.getByTestId(ID.stpPriorityB).selectOption('4096');
  await expect(page.getByTestId(ID.stpPath)).toContainText('No trace yet');
  await expect(page.getByTestId(ID.stpLastFlow)).not.toContainText('B → C');
});

test('TC-708: failing the OSPF link retires the up-link route line', async ({ page, demoPage }) => {
  await demoPage.goto('/routing/ospf-convergence');
  await demoPage.dismissBrief();
  await page.getByTestId(ID.ospfProbe).click();
  await expect(page.getByTestId(ID.ospfCurrent)).toContainText('(link up)');

  await page.getByTestId(ID.ospfFail).click();
  await expect(page.getByTestId(ID.ospfCurrent)).not.toContainText('link up');
  await expect(page.getByTestId(ID.ospfPrevious)).toContainText('(link up)');
});

test('TC-709, TC-710: the VLAN lesson defines its words, waits, and says a drop plainly', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/vlan');
  const words = page.getByTestId(ID.vlanDefinitions);
  await expect(words).toContainText('VLAN');
  await expect(words).toContainText('access');
  await expect(words).toContainText('trunk');
  await expect(page.getByTestId(ID.vlanResult)).toContainText('nothing sent yet');
  await expect(page.getByTestId(ID.traceChip)).toHaveCount(0);

  await page.getByTestId(ID.vlanBreak).click();
  await page.getByTestId(ID.vlanSendAb).click();
  const drop = page.getByTestId(ID.vlanDrop);
  // REQ-350 (TC-1462): the sender's ARP goes unanswered inside its VLAN.
  await expect(drop).toContainText('Nobody in this VLAN answered the ARP, so nothing was sent.');
  await expect(drop).not.toContainText('arp-no-reply');
});

test('TC-2797, TC-3033: the challenges show before the first send; A1 → B1 over the trunk reaches the first', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/vlan');
  // TC-3033: the goals are there from the start, none reached before a send.
  const first = page.getByTestId('challenge-cross-vlan');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('vlan-send-a1-b1')).toHaveText('Send A1 → B1');
  await page.getByTestId('vlan-send-a1-a2').click();
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-cross-vlan-hint')).toHaveCount(0);
  await page.getByTestId('challenge-cross-vlan-hint-button').click();
  await expect(page.getByTestId('challenge-cross-vlan-hint')).toBeVisible();
  await page.getByTestId(ID.vlanSendAb).click();
  await expect(page.getByTestId(ID.vlanResult)).toContainText('DELIVERED');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-cross-vlan-why')).toContainText('eth0.20');
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test.describe('in Japanese', () => {
  test.use({ appLocale: 'ja' });
  test('TC-1462: with the trunk down, the VLAN lesson says nobody in the VLAN answered the ARP', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/vlan');
    await page.getByTestId(ID.vlanBreak).click();
    await page.getByTestId(ID.vlanSendAb).click();
    await expect(page.getByTestId(ID.vlanDrop)).toContainText(
      'この VLAN の中で ARP に答える機器がなく、何も送られませんでした。',
    );
  });
});

for (const viewport of [VIEWPORTS.desktop, VIEWPORTS.phone]) {
  test(`TC-711: the subnet practice card is as tall as its content at ${viewport.width}px`, async ({
    page,
    demoPage,
  }) => {
    await page.setViewportSize(viewport);
    await demoPage.goto('/learning/subnetting');
    const drill = page.getByTestId(ID.subnetDrill);
    await expect(drill).toBeVisible();
    const size = await drill.evaluate((el) => ({ shown: el.clientHeight, full: el.scrollHeight }));
    expect(size.shown).toBeGreaterThanOrEqual(size.full - 1);
  });
}

test('TC-712: the Step-by-Step and Trace Inspector lessons each say what to look at', async ({
  page,
  demoPage,
  lessonPage,
}) => {
  await demoPage.goto('/simulation/step');
  await expect(page.getByTestId(ID.brief)).toContainText('longest');
  const routes = page.getByTestId('step-r1-routes');
  await expect(routes).toContainText('203.0.113.0/24');
  await expect(routes).toContainText('0.0.0.0/0');
  // Server B, 203.0.113.10, is chosen on load.
  await page.getByTestId('step-guess-p24').click();
  await page.getByTestId('step-send').click();
  // One packet was sent, so one trace is recorded, not two.
  await demoPage.waitForTraceCount(1);
  expect(await demoPage.traces()).toHaveLength(1);
  // The row R-1 uses is the longest that matches: /24.
  await lessonPage.stepUntil(() => page.getByTestId('step-route-verdict').isVisible());
  await expect(page.getByTestId('step-route-verdict')).toContainText('203.0.113.0/24');

  // The trace inspector states the rules, not the TTL any device sees (REQ-720).
  await demoPage.goto('/simulation/trace-inspector');
  const traceBrief = page.getByTestId(ID.brief);
  await expect(traceBrief).toContainText('TTL');
  await expect(traceBrief).toContainText('MAC');
  await expect(traceBrief).not.toContainText('61');
});
