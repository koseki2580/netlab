import { describe, expect, it } from 'vitest';
import { LinkShaper } from './LinkShaper';
import type { QueuedSegment } from './LinkQueue';
import type { LinkShaperConfig } from '../types/link';

const SHAPER: LinkShaperConfig = {
  classes: [
    { id: 'ef', dscp: [46], weightPct: 80, queueDepthSegments: 10 },
    { id: 'be', dscp: [], weightPct: 20, queueDepthSegments: 10, default: true },
  ],
};

function queued(id: string, bytes = 1000): QueuedSegment {
  return {
    segment: { id, byteLength: bytes },
    enqueuedAtStep: 0,
    seq: Number(id.replace(/\D/g, '') || 1),
  };
}

describe('LinkShaper', () => {
  it('classifies configured DSCP values and falls back to the default class', () => {
    expect(LinkShaper.classifyDscp(SHAPER, 46)).toBe(0);
    expect(LinkShaper.classifyDscp(SHAPER, 0)).toBe(1);
    expect(LinkShaper.classifyDscp(SHAPER, 10)).toBe(1);
  });

  it('enforces per-class queue depth with class-queue-full drops', () => {
    const shaper = new LinkShaper({
      classes: [{ id: 'be', dscp: [], weightPct: 100, queueDepthSegments: 1, default: true }],
    });

    expect(shaper.enqueue(queued('seg-1'), 0, 0)).toMatchObject({ status: 'enqueued' });
    expect(shaper.enqueue(queued('seg-2'), 0, 0)).toMatchObject({
      status: 'dropped',
      reason: 'class-queue-full',
      classId: 'be',
    });
  });

  it('drains higher-weight classes more often under sustained backlog', () => {
    const shaper = new LinkShaper(SHAPER, 10);
    for (let index = 0; index < 10; index += 1) {
      shaper.enqueue(queued(`ef-${index}`, 500), 46, 0);
      shaper.enqueue(queued(`be-${index}`, 500), 0, 0);
    }

    const drained = Array.from({ length: 10 }, () => shaper.drainOneSlot()?.classId).filter(
      Boolean,
    );

    expect(drained.filter((classId) => classId === 'ef').length).toBeGreaterThan(
      drained.filter((classId) => classId === 'be').length,
    );
  });
  // Deficit round robin (Shreedhar and Varghese, 1996), REQ-785. With an MTU of
  // 10 bytes and a weight of 20 % the quantum is 20 * 10 * 64 / 100 = 128 bytes.
  const DRR: LinkShaperConfig = {
    classes: [
      { id: 'ef', dscp: [46], weightPct: 80, queueDepthSegments: 10 },
      { id: 'be', dscp: [], weightPct: 20, queueDepthSegments: 10, default: true },
    ],
  };
  const deficitOf = (shaper: LinkShaper, id: string) =>
    shaper.getState().classes.find((klass) => klass.id === id)?.deficit;

  it('TC-3850: keeps the unused credit while the queue holds packets and drops it when it empties', () => {
    const shaper = new LinkShaper(DRR, 10);
    shaper.enqueue(queued('be-1', 100), 0, 0);
    shaper.enqueue(queued('be-2', 100), 0, 0);

    expect(shaper.drainOneSlot()).toMatchObject({ classId: 'be', deficit: 28 });
    expect(deficitOf(shaper, 'be')).toBe(28);
    expect(shaper.drainOneSlot()).toMatchObject({ classId: 'be', deficit: 0 });
    expect(deficitOf(shaper, 'be')).toBe(0);
  });

  it('TC-3851: a class that emptied starts its next turn from a deficit of 0', () => {
    const shaper = new LinkShaper(DRR, 10);
    // 128 credit, 100 sent: 28 left as the queue empties.
    shaper.enqueue(queued('be-1', 100), 0, 0);
    shaper.drainOneSlot();
    // A 140-byte packet: 0 + 128 does not fit in one turn; it needs a second.
    shaper.enqueue(queued('be-2', 140), 0, 0);
    shaper.enqueue(queued('be-3', 100), 0, 0);
    expect(deficitOf(shaper, 'be')).toBe(0);
    expect(shaper.drainOneSlot()).toMatchObject({ classId: 'be', deficit: 256 - 140 });
  });
});
