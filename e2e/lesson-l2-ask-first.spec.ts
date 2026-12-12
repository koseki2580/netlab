import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';
import { showStpElection } from './stpElection';

/**
 * TC-3459..TC-3461, TC-3463..TC-3468 — the VLAN, spanning-tree, multicast and
 * OSPF convergence lessons wait for the packet before they say how a send
 * ended (REQ-608), the spanning-tree lesson asks before it names the root and
 * steps through BPDUs (REQ-609, REQ-610), joining the group sends an IGMP
 * Report the snooping table learns from (REQ-611), and the OSPF lesson asks
 * which way the probe goes instead of saying so (REQ-612).
 *
 * A learner review found "delivered" and ✓ while the packet was at the first
 * switch, the root and blocked port on screen before any question, a join
 * that sent nothing, and a brief listing the paths before the first probe.
 */
const S = SEL.packetFirst;

/** Screenshots for a reviewer, only when asked for (`LESSON_SHOTS=<dir>`). */
async function shot(page: Page, name: string) {
  const dir = process.env.LESSON_SHOTS;
  if (dir) await page.screenshot({ path: `${dir}/${name}-${test.info().project.name}.png` });
}

async function packetMoves(page: Page) {
  await expect(page.getByTestId(S.packet)).toHaveAttribute('data-moving', 'true');
}

async function packetRests(page: Page) {
  await expect(page.getByTestId(S.packet)).toHaveAttribute('data-moving', 'false', {
    timeout: 15_000,
  });
}

const drawnBlocked = '[data-edge-id][data-edge-state="blocked"]';

test.describe('the spanning-tree lesson, in English', () => {
  test.use({ viewportPreset: 'wide', appLocale: 'en' });

  test('TC-3459: it asks first, steps through the BPDUs, then names the root and the blocked port', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/stp');
    await demoPage.dismissBrief();
    await expect(page.getByTestId(SEL.stp.rootBridge)).toHaveText('Root bridge: ?');
    await expect(page.getByTestId(SEL.stp.blockedLink)).toHaveText('Blocked link: ?');
    await expect(page.locator(drawnBlocked)).toHaveCount(0);
    await expect(page.getByTestId(SEL.stp.caption)).not.toContainText('Root is');
    await expect(page.getByTestId(SEL.stp.ping('bc'))).toBeDisabled();
    await expect(page.getByTestId(SEL.stp.exchange)).toBeDisabled();

    await page.getByTestId(SEL.stp.predictRoot('switch-a')).click();
    await page.getByTestId(SEL.stp.predictLink('bc')).click();
    await page.getByTestId(SEL.stp.exchange).click();
    await expect(page.getByTestId(SEL.stp.bpduNote)).toContainText(
      'the simulator works the tree out',
    );
    await expect(page.getByTestId(SEL.stp.bpdu)).toHaveCount(1);
    await expect(page.getByTestId(SEL.stp.bpdu).first()).toContainText(
      'Switch A → Switch B, Switch C (claims to be root): root ID 4096/02:00:00:0a:00:01, root path cost 0',
    );
    // Still not answered mid-way.
    await expect(page.getByTestId(SEL.stp.rootBridge)).toHaveText('Root bridge: ?');
    await shot(page, 'stp-en-bpdu-mid');
    for (let i = 0; i < 4; i += 1) await page.getByTestId(SEL.stp.bpduNext).click();
    await expect(page.getByTestId(SEL.stp.bpdu)).toHaveCount(5);
    await expect(page.getByTestId(SEL.stp.bpdu).last()).toContainText(
      'Switch B → Switch C: root ID 4096/02:00:00:0a:00:01, root path cost 19, sender 32768/02:00:00:0b:00:01',
    );

    await expect(page.getByTestId(SEL.stp.verdictRoot)).toHaveAttribute('data-right', 'true');
    await expect(page.getByTestId(SEL.stp.verdictLink)).toHaveAttribute('data-right', 'true');
    await expect(page.getByTestId(SEL.stp.blockedWhy)).toContainText(
      'Switch C’s port to Switch B blocks',
    );
    await expect(page.getByTestId(SEL.stp.rootBridge)).toHaveText(
      'Root bridge: 4096/02:00:00:0a:00:01',
    );
    await expect(page.locator(drawnBlocked)).toHaveCount(1);
    await expect(page.getByTestId(SEL.stp.ping('bc'))).toBeEnabled();
    await shot(page, 'stp-en-result');
  });

  test('TC-3461: a ping says nothing of how it ended until the packet rests', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/stp');
    await demoPage.dismissBrief();
    await page.getByTestId(SEL.stp.priority('switch-c')).selectOption('0');
    await showStpElection(page);
    await page.getByTestId(SEL.stp.ping('bc')).click();
    await packetMoves(page);
    await expect(page.getByTestId(SEL.stp.tracePath)).toHaveText('Sending…');
    await expect(page.getByTestId(SEL.stp.traceStatus)).toHaveCount(0);
    await expect(page.getByTestId(SEL.stp.blockedSegment)).toHaveCount(0);
    await expect(page.getByTestId(S.challenges)).toHaveAttribute('data-reached', '0');
    await shot(page, 'stp-en-ping-mid');
    await packetRests(page);
    await expect(page.getByTestId(SEL.stp.traceStatus)).toHaveText('Trace status: delivered');
    await expect(page.getByTestId(SEL.stp.tracePath)).toHaveText(
      'Host B → Switch B → Switch C → Host C',
    );
    await expect(page.getByTestId(S.challenges)).toHaveAttribute('data-reached', '1');
    await shot(page, 'stp-en-ping-end');
  });
});

test.describe('the spanning-tree lesson, in Japanese', () => {
  test.use({ viewportPreset: 'wide', appLocale: 'ja' });

  test('TC-3460: priorities are multiples of 4096, and a new one asks again', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/stp');
    await demoPage.dismissBrief();
    await showStpElection(page);
    const values = await page
      .getByTestId(SEL.stp.priority('switch-c'))
      .locator('option')
      .evaluateAll((options) =>
        options.map((option) => Number((option as HTMLOptionElement).value)),
      );
    expect(values).toEqual(Array.from({ length: 16 }, (_, i) => i * 4096));

    await page.getByTestId(SEL.stp.priority('switch-c')).selectOption('0');
    await expect(page.getByTestId(SEL.stp.electionResult)).toHaveCount(0);
    await expect(page.getByTestId(SEL.stp.rootBridge)).toHaveText('ルートブリッジ: ?');
    await expect(page.getByTestId(SEL.stp.caption)).toContainText('どのスイッチがルートになり');
    await expect(page.getByTestId(SEL.stp.election)).toContainText('どのスイッチがルートになる？');
    await shot(page, 'stp-ja-ask-again');
  });
});

test.describe('the multicast lesson, in English', () => {
  test.use({ viewportPreset: 'wide', appLocale: 'en' });

  test('TC-3463: joining sends an IGMP Report, and SW1’s table learns the port when it arrives', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/multicast');
    await expect(page.getByTestId(SEL.multicast.groupMac)).toHaveText('01:00:5e:01:02:03');
    await page.getByTestId(SEL.multicast.membership('a')).click();
    await packetMoves(page);
    await expect(page.getByTestId(SEL.multicast.snoopingRow)).toHaveCount(0);
    await expect(page.getByTestId(SEL.multicast.igmpLine)).toContainText(
      'Receiver-A sends an IGMP Membership Report to 224.1.2.3 (01:00:5e:01:02:03)',
    );
    await shot(page, 'multicast-en-report-mid');
    await packetRests(page);
    await expect(page.getByTestId(SEL.multicast.snoopingRow)).toHaveText(
      'VLAN 10 · 224.1.2.3 (01:00:5e:01:02:03) → fa0/2',
    );
    await expect(page.getByTestId(SEL.multicast.igmpLine)).toContainText(
      'SW1 read it on fa0/2 and added fa0/2',
    );
    await expect(
      page.getByTestId(SEL.traceFilter.hop).filter({ hasText: 'SW1' }).first(),
    ).toBeVisible();
    expect((await demoPage.traces()).some((trace) => trace.srcNodeId === 'receiver-a')).toBe(true);
    await shot(page, 'multicast-en-report-end');

    // Leaving sends a Leave Group to 224.0.0.2, and the row goes when it arrives.
    await page.getByTestId(SEL.multicast.membership('a')).click();
    await expect(page.getByTestId(SEL.multicast.igmpLine)).toContainText(
      'IGMP Leave Group to 224.0.0.2',
    );
    await packetRests(page);
    await expect(page.getByTestId(SEL.multicast.snoopingRow)).toHaveCount(0);
  });
});

test.describe('the multicast lesson, in Japanese', () => {
  test.use({ viewportPreset: 'wide', appLocale: 'ja' });

  test('TC-3464: the result waits for the group frame to arrive', async ({ page, demoPage }) => {
    await demoPage.goto('/networking/multicast');
    await page.getByTestId(SEL.multicast.membership('a')).click();
    await packetRests(page);
    await page.getByTestId(SEL.multicast.send).click();
    await packetMoves(page);
    await expect(page.getByTestId(SEL.multicast.result)).toHaveText('送っています…');
    await expect(page.getByTestId(SEL.multicast.outcome('a'))).toHaveCount(0);
    await expect(page.getByTestId(S.challenges)).toHaveAttribute('data-reached', '0');
    await shot(page, 'multicast-ja-send-mid');
    await packetRests(page);
    await expect(page.getByTestId(SEL.multicast.result)).toHaveText('A が受信');
    await expect(page.getByTestId(S.challenges)).toHaveAttribute('data-reached', '1');
    await shot(page, 'multicast-ja-send-end');
  });
});

test.describe('the multicast lesson on a phone', () => {
  test.use({ viewportPreset: 'phone', appLocale: 'ja' });

  test('TC-3465: no link runs through a device, and every receiver’s note is inside the diagram', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/multicast');
    await page.getByTestId(SEL.multicast.membership('a')).click();
    await packetRests(page);
    await page.getByTestId(SEL.multicast.send).click();
    await packetRests(page);
    await page.getByTestId(SEL.canvas.root).scrollIntoViewIfNeeded();
    const layout = await page.evaluate(() => {
      const canvas = document
        .querySelector('[data-testid="netlab-canvas"]')!
        .getBoundingClientRect();
      const nodes = Array.from(document.querySelectorAll('[data-testid="topology-node"]'));
      const boxes = nodes.map((node) => {
        const box = node.getBoundingClientRect();
        const id = node.closest('[data-id]')?.getAttribute('data-id') ?? '?';
        return { id, l: box.left + 4, r: box.right - 4, t: box.top + 4, b: box.bottom - 4 };
      });
      const through: string[] = [];
      const paths = Array.from(document.querySelectorAll<SVGPathElement>('.netlab-edge path'));
      for (const path of paths) {
        const matrix = path.getScreenCTM();
        const length = path.getTotalLength();
        if (!matrix || !(length > 0)) continue;
        for (let at = 0; at <= length; at += 2) {
          const p = path.getPointAtLength(at);
          const x = matrix.a * p.x + matrix.c * p.y + matrix.e;
          const y = matrix.b * p.x + matrix.d * p.y + matrix.f;
          for (const box of boxes) {
            if (x > box.l && x < box.r && y > box.t && y < box.b) through.push(box.id);
          }
        }
      }
      // A receiver's note is drawn under its box, in its own width: two or three lines.
      const notesOut = nodes
        .filter((node) =>
          node.closest('[data-id]')?.getAttribute('data-id')?.startsWith('receiver'),
        )
        .flatMap((node) => {
          const box = node.getBoundingClientRect();
          const after = getComputedStyle(node, '::after');
          const height = Number.parseFloat(after.height) || 0;
          const scale = box.width / (node as HTMLElement).offsetWidth || 1;
          const bottom = box.bottom + height * scale;
          return bottom > canvas.bottom || box.left < canvas.left || box.right > canvas.right
            ? [node.closest('[data-id]')?.getAttribute('data-id') ?? '?']
            : [];
        });
      return { paths: paths.length, through: [...new Set(through)], notesOut };
    });
    expect(layout.paths).toBeGreaterThanOrEqual(4);
    expect(layout.through).toEqual([]);
    expect(layout.notesOut).toEqual([]);
    await shot(page, 'multicast-phone-ja');
  });
});

test.describe('the VLAN lesson on a phone', () => {
  test.use({ viewportPreset: 'phone', appLocale: 'ja' });

  test('TC-3466: the latest result says it is sending until the packet rests', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/vlan');
    await page.getByTestId(SEL.vlanLesson.sendA1B1).click();
    await packetMoves(page);
    await expect(page.getByTestId(SEL.vlanLesson.result)).toHaveText('送っています…');
    await shot(page, 'vlan-phone-ja-mid');
    await packetRests(page);
    await expect(page.getByTestId(SEL.vlanLesson.result)).toHaveText('届いた');
    await shot(page, 'vlan-phone-ja-end');
  });
});

test.describe('the OSPF convergence lesson', () => {
  test.use({ viewportPreset: 'wide', appLocale: 'en' });

  test('TC-3467: the brief asks instead of naming the paths, and a send folds it', async ({
    page,
  }) => {
    await page.goto('/#/routing/ospf-convergence');
    const card = page.getByTestId(SEL.brief.fullCard);
    await expect(card).toBeVisible();
    await expect(card).toContainText(
      'Which router does R1 hand the probe to? Predict it, then send.',
    );
    await expect(card).toContainText('After the failure, which way does R1 send it now?');
    await expect(card).not.toContainText('via the lower-cost R2 path');
    await expect(card).not.toContainText('leaves R1 through R3');
    await shot(page, 'ospf-en-brief');

    await page.getByTestId(SEL.ospfLesson.sendProbe).click();
    await expect(card).toHaveCount(0);
    await expect(page.getByTestId(SEL.brief.strip)).toBeVisible();
  });

  test('TC-3468: the probe route and the prediction wait for the probe to arrive', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/routing/ospf-convergence');
    await demoPage.dismissBrief();
    await page.getByTestId(SEL.ospfLesson.predict('R2')).click();
    await page.getByTestId(SEL.ospfLesson.sendProbe).click();
    await packetMoves(page);
    await expect(page.getByTestId(SEL.ospfLesson.routeCurrent)).toHaveText('Probe route: Sending…');
    await expect(page.getByTestId(SEL.ospfLesson.predictResult)).toHaveCount(0);
    await shot(page, 'ospf-en-probe-mid');
    await packetRests(page);
    await expect(page.getByTestId(SEL.ospfLesson.routeCurrent)).toContainText(
      'C1 → R1 → R2 → R4 → C2',
    );
    const verdict = page.getByTestId(SEL.ospfLesson.predictResult);
    await expect(verdict).toHaveAttribute('data-right', 'true');
    await expect(verdict).toContainText('R1 handed it to R2 (you predicted R2)');
    await shot(page, 'ospf-en-probe-end');
  });
});
