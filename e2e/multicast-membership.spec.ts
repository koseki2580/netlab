import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

test.use({ viewportPreset: 'wide' });

/**
 * TC-110 — the IGMP lesson's subject actually happens.
 *
 * The lesson is called "join/leave groups and observe VLAN-scoped delivery",
 * and no delivery ever occurred: every group datagram was dropped as "no
 * route" whether or not anyone had joined, so joining changed no outcome the
 * learner could see. Two things were wrong at once — a host had no way to
 * accept an address it does not own, and the worker engine, which is the one
 * every browser uses, discarded the join without a word. Either alone leaves
 * the lesson silent, so this asks the question through the whole chain.
 */
test('a receiver that joins the group receives the multicast', async ({ page, demoPage }) => {
  await demoPage.goto('/networking/multicast');
  await expect(page.getByTestId(SEL.app.root)).toBeVisible();
  await expect(page.getByTestId(SEL.canvas.node).first()).toBeVisible();

  const hops = page.getByTestId(SEL.traceFilter.hop);

  // Nobody has joined: the traffic reaches the receivers and they discard it,
  // which is what a host does with a group it is not a member of.
  await page.getByTestId(SEL.multicast.send).click();
  // (The row's reason may be the code or its words, so the drop is found by its event.)
  await expect(hops.filter({ hasText: 'DROP' }).filter({ hasText: 'Receiver-B' })).toHaveCount(1);

  // The lesson sends one datagram per VLAN-10 receiver, so both must join
  // before the run is free of drops.
  for (const label of ['a', 'b']) {
    await page.getByTestId(SEL.multicast.membership(label)).click();
  }
  await page.getByTestId(SEL.multicast.send).click();

  await expect(hops.filter({ hasText: 'DELIVER' }).first()).toBeVisible();
  await expect(hops.filter({ hasText: 'DROP' })).toHaveCount(0);
});

/** REQ-449 — the first challenge is reached by what the engine did: SW1 keeps B's copy off its port. */
test('TC-2893: after the first send, joining only A and sending reaches the first challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/multicast');
  // Nothing is sent until the learner presses Send (REQ-515).
  const first = page.getByTestId('challenge-only-member');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-only-member-hint')).toHaveCount(0);
  await page.getByTestId('challenge-only-member-hint-button').click();
  await expect(page.getByTestId('challenge-only-member-hint')).toBeVisible();
  await page.getByTestId(SEL.multicast.membership('a')).click();
  // Joining sends nothing by itself.
  await expect(first).toHaveAttribute('data-reached', 'false');
  await page.getByTestId(SEL.multicast.send).click();
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-only-member-why')).toContainText('no-egress-in-vlan');
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

/** T3 — RFC 1112 §6.4: a datagram to the group goes to 01:00:5e:01:02:03, and nobody is asked by ARP. */
test('TC-3077: sending to 224.1.2.3 shows no ARP question on the timeline', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/multicast');
  const hops = page.getByTestId(SEL.traceFilter.hop);
  await page.getByTestId(SEL.multicast.send).click();
  // (The row's reason may be the code or its words, so the drop is found by its event.)
  await expect(hops.filter({ hasText: 'DROP' }).filter({ hasText: 'Receiver-B' })).toHaveCount(1);
  await expect(hops.filter({ hasText: /ARP/ })).toHaveCount(0);
  // The timeline shows the last datagram, so both VLAN 10 receivers join.
  for (const label of ['a', 'b']) {
    await page.getByTestId(SEL.multicast.membership(label)).click();
  }
  await page.getByTestId(SEL.multicast.send).click();
  await expect(hops.filter({ hasText: 'DELIVER' }).first()).toBeVisible();
  await expect(hops.filter({ hasText: /ARP/ })).toHaveCount(0);
});
