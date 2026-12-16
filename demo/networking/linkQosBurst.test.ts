/** REQ-660 — the per-link QoS lesson's burst through the simulator's link queue (TC-3580). */
import { describe, expect, it } from 'vitest';
import { linkQosChallenges, runBurst } from './linkQosBurst';

const LINK = { bandwidthBps: 1_000_000, propagationDelayMs: 20, queuePackets: 4 };
const reached = (link: typeof LINK | null) =>
  linkQosChallenges(link).map((challenge) => challenge.reached);

describe('TC-3580: a burst of 8 packets into a queue', () => {
  it.each([
    [1, 2, 44],
    [4, 5, 80],
    [10, 8, 116],
  ])('a queue of %i delivers %i, the last after %i ms', (queuePackets, arrived, last) => {
    const run = runBurst({ ...LINK, queuePackets });
    expect(run.arrived).toBe(arrived);
    expect(run.dropped).toBe(8 - arrived);
    expect(run.lastArrivalMs).toBe(last);
  });

  it('sends one packet at a time, each right behind the one before, and drops the tail', () => {
    const { packets } = runBurst(LINK);
    expect(packets.map((packet) => packet.sendFrom)).toEqual([0, 12, 24, 36, 48, null, null, null]);
    expect(packets.map((packet) => packet.dropped)).toEqual([
      false,
      false,
      false,
      false,
      false,
      true,
      true,
      true,
    ]);
  });

  it('more bandwidth shortens the sending, not the propagation', () => {
    const run = runBurst({ ...LINK, queuePackets: 10, bandwidthBps: 12_000_000 });
    expect(run.lastArrivalMs).toBe(8 * 1 + 20);
  });

  it('the goals need a queue long enough, and then bandwidth', () => {
    expect(reached(null)).toEqual([false, false]);
    expect(reached(LINK)).toEqual([false, false]);
    expect(reached({ ...LINK, queuePackets: 10 })).toEqual([true, false]);
    expect(reached({ ...LINK, queuePackets: 10, bandwidthBps: 10_000_000 })).toEqual([true, true]);
    expect(reached({ bandwidthBps: 10_000_000, propagationDelayMs: 0, queuePackets: 10 })).toEqual([
      true,
      false,
    ]);
  });
});
