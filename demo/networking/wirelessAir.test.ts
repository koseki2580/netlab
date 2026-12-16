/** REQ-664 — the wireless lesson's air and join, worked out by one model (TC-3587, TC-3588). */
import { describe, expect, it } from 'vitest';
import {
  CONTROL_US,
  DATA_US,
  DIFS_US,
  JOIN_STEPS,
  SIFS_US,
  joinProgress,
  runAir,
} from './wirelessAir';

const run = (bHearsA: boolean, rtsCts: boolean, carrierSense = true) =>
  runAir({ bHearsA, rtsCts, carrierSense });

describe('TC-3587: two stations with a frame each for one AP', () => {
  it('hidden without RTS/CTS: both data frames overlap at the AP and nothing is acknowledged', () => {
    const air = run(false, false);
    expect(air.collided).toEqual(['A', 'B']);
    expect(air.delivered).toEqual([]);
    const [a, b] = air.frames;
    expect(b!.start).toBeLessThan(a!.end);
    expect(air.frames.some((frame) => frame.kind === 'ack')).toBe(false);
  });

  it('when B hears A it waits for the whole exchange, then a DIFS and its backoff', () => {
    const air = run(true, false);
    expect(air.delivered).toEqual(['A', 'B']);
    const ackA = air.frames.find((frame) => frame.of === 'A' && frame.kind === 'ack')!;
    const dataB = air.frames.find((frame) => frame.of === 'B' && frame.kind === 'data')!;
    expect(dataB.start).toBeGreaterThanOrEqual(ackA.end + DIFS_US);
    expect(air.bWaits?.nav).toBe(false);
  });

  it('hidden with RTS/CTS: the CTS makes B wait, at the cost of an RTS, a CTS and two SIFS each', () => {
    const air = run(false, true);
    expect(air.delivered).toEqual(['A', 'B']);
    expect(air.bWaits?.nav).toBe(true);
    expect(air.endUs - run(true, false).endUs).toBe(2 * (2 * CONTROL_US + 2 * SIFS_US));
  });

  it('with carrier sense off both collide, heard or not, with RTS/CTS or not', () => {
    for (const hears of [true, false])
      for (const rts of [true, false]) expect(run(hears, rts, false).delivered).toEqual([]);
  });

  it('the AP answers one SIFS after the frame', () => {
    const [data, ack] = run(true, false).frames;
    expect(data!.start).toBe(DIFS_US);
    expect(data!.end - data!.start).toBe(DATA_US);
    expect(ack!.start - data!.end).toBe(SIFS_US);
  });
});

describe('TC-3588: joining, frame by frame', () => {
  it('goes through states 1, 2, 3, 4 and lets data through only after M4', () => {
    const states = JOIN_STEPS.map((_, index) => joinProgress(index + 1));
    expect([...new Set(states.map((entry) => entry.state))]).toEqual([1, 2, 3, 4]);
    expect(states.map((entry) => entry.data)).toEqual([...Array(8).fill(false), true]);
    expect(joinProgress(0)).toEqual({ state: 1, data: false });
    expect(JOIN_STEPS[4]!.id).toBe('assoc-response');
    expect(joinProgress(5)).toEqual({ state: 3, data: false });
  });
});
