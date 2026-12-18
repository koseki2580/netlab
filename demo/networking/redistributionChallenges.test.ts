/** REQ-449 — the route-redistribution lesson's challenges, checked by the model (TC-2966). */
import { describe, expect, it } from 'vitest';
import type { SourceId } from './redistribution';
import {
  START_STATE,
  fixTruth,
  redistributionChallenges,
  type RedistributionState,
} from './redistributionChallenges';

const challenge = (change: Partial<RedistributionState>, id: string) => {
  const found = redistributionChallenges({ ...START_STATE, ...change }).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};
const without = (...ids: SourceId[]) => START_STATE.present.filter((id) => !ids.includes(id));

describe('TC-2966: the redistribution challenges are reached by the sources and fix the model says reach them', () => {
  it('none is reached with every source on and no fix', () => {
    expect(redistributionChallenges(START_STATE).map((c) => c.reached)).toEqual([false, false]);
  });

  it('via-r7: static and R8 off installs R7 over RIP on AD 110 < 120; static off alone installs R8; RIP off too does not count', () => {
    const reached = challenge({ present: without('static', 'ospf-r8') }, 'via-r7');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('AD 110, below RIP’s 120');
    expect(reached.why.en).toContain('Off: the static route, OSPF via R8');
    expect(reached.why.ja).toContain('AD 110');
    expect(challenge({ present: without('static') }, 'via-r7').reached).toBe(false);
    expect(challenge({ present: without('static', 'ospf-r8', 'rip-r9') }, 'via-r7').reached).toBe(
      false,
    );
  });

  it('direct-keeping-ad: the tag fix sends R2 → RA in 1 hop with OSPF still at AD 110; the distance fix does too but at AD 125', () => {
    const reached = challenge({ fix: 'tag', fixPredictedRight: true }, 'direct-keeping-ad');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('AD 110');
    expect(reached.why.en).toContain('tag 100, so R2 refuses to install it');
    expect(reached.why.en).toContain('R2 → RA, 1 hop instead of 4');
    expect(reached.why.ja).toContain('4 ホップではなく 1 ホップ');
    expect(
      challenge({ fix: 'distance', fixPredictedRight: true }, 'direct-keeping-ad').reached,
    ).toBe(false);
  });
});

/** REQ-737 — a fix counts only after a locked, right prediction of its outcome (TC-3754). */
describe('TC-3754: each fix has a path and a reason to predict, and the challenge needs the right prediction', () => {
  it('the model’s answers: tag → direct by the tag filter, distance → direct by AD, none → the long way', () => {
    expect(fixTruth('tag')).toEqual({ path: 'direct', reason: 'tag' });
    expect(fixTruth('distance')).toEqual({ path: 'direct', reason: 'ad' });
    expect(fixTruth('none')).toEqual({ path: 'long', reason: 'ospf-wins' });
  });
  it('the tag fix with a wrong locked prediction does not reach direct-keeping-ad', () => {
    expect(challenge({ fix: 'tag', fixPredictedRight: false }, 'direct-keeping-ad').reached).toBe(
      false,
    );
    expect(challenge({ fix: 'tag', fixPredictedRight: true }, 'direct-keeping-ad').reached).toBe(
      true,
    );
  });
});
