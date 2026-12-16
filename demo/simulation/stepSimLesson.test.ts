/**
 * TC-3560: the Step-by-Step lesson's destinations, sent through the engine
 * (REQ-650). The row and the next-hop router the page judges a prediction by
 * are read from the engine's own decision at R-1, never written down here twice.
 */
import { describe, expect, it } from 'vitest';
import { simHarness } from '../networking/simHarness';
import {
  STEP_DESTINATIONS,
  STEP_LESSON_TOPOLOGY,
  STEP_ROUTES,
  r1Decision,
  stepPacket,
} from './stepSimLesson';

async function send(dstIp: string) {
  const harness = simHarness(STEP_LESSON_TOPOLOGY);
  await harness.sendPacket(stepPacket(dstIp));
  return harness.state().traces;
}

describe('TC-3560: R-1 uses the longest row that matches, and each destination uses another one', () => {
  it.each([
    ['203.0.113.10', '203.0.113.0/24', 'R-3', ['203.0.113.0/24', '0.0.0.0/0']],
    [
      '203.0.113.200',
      '203.0.113.128/25',
      'R-4',
      ['203.0.113.128/25', '203.0.113.0/24', '0.0.0.0/0'],
    ],
    ['198.51.100.10', '0.0.0.0/0', 'R-2', ['0.0.0.0/0']],
  ])('%s: the row %s, so the packet goes to %s', async (dstIp, row, router, matches) => {
    const traces = await send(dstIp);
    expect(traces).toHaveLength(1);
    const trace = traces[0]!;
    const decision = r1Decision(trace)!;
    expect(decision.row).toBe(row);
    expect(decision.router).toBe(router);
    expect(decision.matches).toEqual(matches);
    expect(trace.status).toBe('delivered');
    const host = STEP_DESTINATIONS.find((d) => d.ip === dstIp)!;
    expect(trace.hops[trace.hops.length - 1]!.nodeId).toBe(host.nodeId);
  });

  it('the rows the learner chooses from are not in order of length, and the packet is a ping with no text in it', () => {
    expect(STEP_ROUTES.map((r) => r.destination)).toEqual([
      '0.0.0.0/0',
      '203.0.113.0/24',
      '203.0.113.128/25',
    ]);
    const ip = stepPacket('203.0.113.10').frame.payload;
    expect('protocol' in ip && ip.protocol).toBe(1);
  });
});
