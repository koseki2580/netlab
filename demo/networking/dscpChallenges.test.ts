/** REQ-449 — the DSCP lesson's challenges, checked by the shaper decision the engine traced (TC-2988). */
import { describe, expect, it } from 'vitest';
import {
  DSCP_CHOICES,
  dscpChallenges,
  dscpLessonActions,
  dscpObservation,
  dscpTopology,
  dscpWhy,
} from './dscpChallenges';
import { simHarness } from './simHarness';

const setup = () => {
  const h = simHarness(dscpTopology());
  const actions = dscpLessonActions(h.sendPacket);
  const challenge = (id: string) => {
    const found = dscpChallenges(dscpObservation(h.state())).find((c) => c.id === id);
    if (!found) throw new Error(`no challenge ${id}`);
    return found;
  };
  return { h, actions, challenge };
};

describe('TC-2988: the DSCP challenges are reached by the class the engine’s shaper chose for one marked packet', () => {
  it('none is reached before any send, nor by an unmarked packet', async () => {
    const { actions, challenge } = setup();
    expect([challenge('ef-queue').reached, challenge('marked-but-be').reached]).toEqual([
      false,
      false,
    ]);
    await actions.sendMarked(0);
    expect(challenge('ef-queue').reached).toBe(false);
    expect(challenge('marked-but-be').reached).toBe(false);
  });

  it('ef-queue: one packet marked 46 is queued as ef with 80% of the link; one marked 34 is not', async () => {
    const { actions, challenge } = setup();
    await actions.sendMarked(34);
    expect(challenge('ef-queue').reached).toBe(false);
    await actions.sendMarked(46);
    const reached = challenge('ef-queue');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('DSCP 46 (EF)');
    expect(reached.why.en).toContain('queued it as ef, the class with 80% of the link');
    expect(reached.why.ja).toContain('回線の 80% を持つ');
  });

  it('marked-but-be: one packet marked 34 (AF41) falls into be with 20%; one marked 0 is not marked', async () => {
    const { actions, challenge } = setup();
    await actions.sendMarked(0);
    expect(challenge('marked-but-be').reached).toBe(false);
    await actions.sendMarked(34);
    const reached = challenge('marked-but-be');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('DSCP 34 (AF41)');
    expect(reached.why.en).toContain('lists only 46 for ef');
    expect(reached.why.en).toContain('default class be with 20%');
    expect(reached.why.ja).toContain('既定のクラス be');
  });
});

describe('TC-3582: the lesson’s reason names the queue the engine chose and the byte on the wire', () => {
  it.each(DSCP_CHOICES.map((choice) => choice.dscp))('DSCP %i', async (dscp) => {
    const { h, actions } = setup();
    await actions.sendMarked(dscp);
    const { shaped } = dscpObservation(h.state());
    expect(shaped?.dscp).toBe(dscp);
    expect(shaped?.classId).toBe(dscp === 46 ? 'ef' : 'be');
    expect(dscpWhy(shaped!).en).toContain(`R1 put it in ${shaped!.classId}`);
    const byte = { 0: '0x00', 10: '0x28', 34: '0x88', 46: '0xB8', 48: '0xC0' }[dscp];
    expect(dscpWhy(shaped!).en).toContain(`× 4 = ${byte}`);
    expect(dscpWhy(shaped!).ja).toContain(`× 4 ＝ ${byte}`);
  });
});
