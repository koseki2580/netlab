/** REQ-377 — L4S: early ECN marks keep the queue short and the line full (TC-1830..TC-1832). */
import { describe, expect, it } from 'vitest';
import { CAPACITY, SCENARIOS, simulate } from './l4s';

describe('TC-1830: a classic sender must choose between delay and a full line', () => {
  it('a deep buffer keeps the line nearly full, but the queue reaches 20 ms', () => {
    const deep = simulate('classic-deep');
    expect(deep.utilisationPct).toBeGreaterThan(95);
    expect(deep.maxDelayMs).toBe(20);
    expect(deep.drops).toBeGreaterThan(0);
  });
  it('a shallow buffer keeps delay low, but halving leaves the line idle', () => {
    const shallow = simulate('classic-shallow');
    expect(shallow.maxDelayMs).toBeLessThanOrEqual(4);
    expect(shallow.utilisationPct).toBeLessThan(90);
  });
});

describe('TC-1831: an L4S sender keeps the line full with a short queue and loses nothing', () => {
  it('full line, worst delay under a third of the deep buffer’s, no drops, only marks', () => {
    const l4s = simulate('l4s');
    expect(l4s.utilisationPct).toBe(100);
    expect(l4s.maxDelayMs).toBeLessThan(simulate('classic-deep').maxDelayMs / 3);
    expect(l4s.drops).toBe(0);
    expect(l4s.marks).toBeGreaterThan(0);
  });
});

describe('TC-1832: the signal differs — classic senders hear of a full queue by loss, L4S by marks', () => {
  it('classic runs mark nothing; the L4S run drops nothing', () => {
    expect(simulate('classic-deep').marks).toBe(0);
    expect(simulate('classic-shallow').marks).toBe(0);
    expect(simulate('l4s').rounds.every((round) => round.dropped === 0)).toBe(true);
  });
});

describe('TC-2703: an L4S sender responds to a drop like a classic one (RFC 9331 §4.3)', () => {
  it('with a 10-packet buffer the L4S run drops, and each drop halves its window', () => {
    const tiny = simulate('l4s', 10);
    expect(tiny.drops).toBeGreaterThan(0);
    const rounds = tiny.rounds;
    let halvings = 0;
    for (let index = 0; index + 1 < rounds.length; index++) {
      if (rounds[index]!.dropped > 0) {
        expect(rounds[index + 1]!.window).toBe(Math.floor(rounds[index]!.window / 2));
        halvings += 1;
      }
    }
    expect(halvings).toBeGreaterThan(0);
  });
});

describe('TC-2704: the bottleneck counts whole packets', () => {
  it('every round’s window, queue, drops and marks are whole numbers, in every run', () => {
    for (const scenario of SCENARIOS) {
      for (const buffer of [10, 20, 30, 100, 200]) {
        const outcome = simulate(scenario, buffer);
        expect(Number.isInteger(outcome.drops)).toBe(true);
        expect(Number.isInteger(outcome.marks)).toBe(true);
        for (const round of outcome.rounds) {
          for (const value of [round.window, round.queue, round.dropped, round.marked]) {
            expect(Number.isInteger(value)).toBe(true);
          }
        }
      }
    }
  });
});

describe('TC-2705: a classic buffer of one bandwidth-delay product keeps one flow’s line full', () => {
  it('100 packets of buffer (one round trip’s worth): the window halves to about the line rate, 100 % used', () => {
    expect(simulate('classic-deep', CAPACITY).utilisationPct).toBe(100);
  });
});
