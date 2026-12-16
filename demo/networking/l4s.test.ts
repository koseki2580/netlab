/** REQ-377 — L4S: early ECN marks keep the queue short and the line full (TC-1830..TC-1832). */
import { describe, expect, it } from 'vitest';
import { afterFirstDrop, CAPACITY, INCREASE, MARK_THRESHOLD, SCENARIOS, simulate } from './l4s';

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
  it('line 98.5 % used (well above the shallow buffer’s), worst delay 2 ms, under a third of the deep buffer’s, no drops, only marks', () => {
    const l4s = simulate('l4s');
    expect(l4s.utilisationPct).toBe(98.5);
    expect(l4s.utilisationPct).toBeGreaterThan(simulate('classic-shallow').utilisationPct + 10);
    expect(l4s.maxDelayMs).toBe(2);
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
  it('with an 8-packet buffer the L4S run drops, and each drop halves its window', () => {
    const tiny = simulate('l4s', 8);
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
      for (const buffer of [0, 8, 10, 20, 30, 100, 200]) {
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

describe('TC-2801: the bottleneck marks every packet it sends while the queue is above the threshold, and the sender smooths the marked share (α, g = 1/16)', () => {
  const rounds = simulate('l4s').rounds;
  it('a round whose queue is above 5 packets has every delivered packet marked; one at or below has none', () => {
    for (const round of rounds) {
      const delivered = Math.min(round.window, CAPACITY);
      expect(round.marked).toBe(round.queue > MARK_THRESHOLD ? delivered : 0);
    }
    expect(rounds.some((round) => round.marked === CAPACITY)).toBe(true);
  });
  it('after a marked round the window is cut by window × α / 2, α the moving average (g = 1/16, from 1) of the marked share', () => {
    let alpha = 1;
    let cuts = 0;
    for (let index = 0; index + 1 < rounds.length; index++) {
      const round = rounds[index]!;
      alpha = (1 - 1 / 16) * alpha + (1 / 16) * (round.marked / Math.min(round.window, CAPACITY));
      if (round.marked > 0) {
        expect(rounds[index + 1]!.window).toBe(
          round.window + INCREASE - Math.ceil((round.window * alpha) / 2),
        );
        cuts += 1;
      } else {
        expect(rounds[index + 1]!.window).toBe(round.window + INCREASE);
      }
    }
    expect(cuts).toBeGreaterThan(0);
  });
});

describe('TC-3632: how full a classic sender leaves the line after its first drop', () => {
  it('behind 20 packets of buffer the window falls from 125 to 62, under the line’s 100', () => {
    expect(afterFirstDrop('classic-shallow')).toEqual({ before: 125, after: 62, usedPct: 62 });
  });
  it('behind 100 packets it falls from 205 to 102, which still fills the line', () => {
    expect(afterFirstDrop('classic-deep')).toEqual({ before: 205, after: 102, usedPct: 100 });
  });
});
