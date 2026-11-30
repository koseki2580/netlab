/** REQ-449 — The MAC learning lesson's challenges, checked by its model (TC-2646). */
import { describe, expect, it } from 'vitest';
import { AGEING_TIME_S, agedScene } from './macLearning';
import { macLearningChallenges, type MacLearningChallengeState } from './macLearningChallenges';

/** The ageing controls when they first appear. */
const INITIAL: MacLearningChallengeState = { idleS: 400, ageingS: AGEING_TIME_S };

const challenge = (state: Partial<MacLearningChallengeState>, id: string) =>
  macLearningChallenges({ ...INITIAL, ...state }).find((c) => c.id === id)!;

describe('TC-2646: the MAC learning challenges are reached only by settings the model says reach them', () => {
  it('none is reached in the lesson’s initial state', () => {
    expect(macLearningChallenges(INITIAL).map((c) => [c.id, c.reached])).toEqual([
      ['keep-entry', false],
      ['longest-silence', false],
      ['flood-soon', false],
    ]);
  });

  it('an ageing time above 400 s keeps A’s entry after 400 s of silence; exactly 400 s does not', () => {
    const reached = challenge({ ageingS: 420 }, 'keep-entry');
    expect(reached.reached).toBe(true);
    expect(agedScene(400, 420).egress).toEqual([1]);
    expect(reached.why.en).toContain('refreshed 400 s before');
    expect(reached.why.en).toContain('leaves by port 1 only');
    expect(challenge({ ageingS: 390 }, 'keep-entry').reached).toBe(false);
    // Shortening the silence instead breaks the stated limit.
    expect(challenge({ idleS: 120 }, 'keep-entry').reached).toBe(false);
  });

  it('with the 300 s ageing time, 290 s is the longest silence that still forwards; 280 s and 300 s are not', () => {
    const reached = challenge({ idleS: 290 }, 'longest-silence');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('After 300 s it has reached the ageing time');
    expect(reached.why.en).toContain('floods out of ports 1, 3, 4');
    expect(challenge({ idleS: 280 }, 'longest-silence').reached).toBe(false);
    expect(challenge({ idleS: 300 }, 'longest-silence').reached).toBe(false);
    expect(challenge({ idleS: 410, ageingS: 420 }, 'longest-silence').reached).toBe(false);
  });

  it('a 60 s ageing time floods B → A after 60 s of silence; a 90 s one does not', () => {
    const reached = challenge({ idleS: 60, ageingS: 60 }, 'flood-soon');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('60 s ageing time, 60 s of silence');
    expect(reached.why.ja).toContain('ポート 1, 3, 4 へフラッディング');
    expect(challenge({ idleS: 60, ageingS: 90 }, 'flood-soon').reached).toBe(false);
    expect(challenge({ idleS: 70, ageingS: 60 }, 'flood-soon').reached).toBe(false);
  });
});

describe('TC-2726: the longest-silence challenge asks for an estimate in seconds, valued by the switch model', () => {
  it('its value is the 290 s that reaches it; the other two ask for none', () => {
    const [keep, longest, flood] = macLearningChallenges(INITIAL);
    expect(longest!.estimate).toMatchObject({ unit: { en: 's', ja: '秒' }, value: 290 });
    expect(challenge({ idleS: longest!.estimate!.value }, 'longest-silence').reached).toBe(true);
    // The naive answer is the ageing time itself; an entry that old is already removed.
    expect(longest!.estimate!.gap.en).toContain('300 s');
    expect(keep!.estimate).toBeUndefined();
    expect(flood!.estimate).toBeUndefined();
  });
});

describe('TC-2816: the longest-silence estimate names the slider step and explains each direction of miss', () => {
  const estimate = macLearningChallenges({ idleS: 100, ageingS: AGEING_TIME_S }).find(
    (c) => c.id === 'longest-silence',
  )!.estimate!;
  it('the question says the slider moves in 10 s steps', () => {
    expect(estimate.question?.ja).toBe(
      'まず予想：10 秒刻みのスライダーで、B → A がまだ 1 つのポートからだけ出る最長の沈黙は何秒？',
    );
    expect(estimate.question?.en).toContain('10 s steps');
  });
  it('300 s, the boundary itself, is told that an entry exactly 300 s old is removed; a low one that 290 s still forwards', () => {
    expect(estimate.gapHigh?.en).toContain('exactly 300 s old');
    expect(estimate.gapHigh?.ja).toContain('ちょうど 300 秒');
    expect(estimate.gapLow?.en).toContain('290 s');
    expect(estimate.gapLow?.ja).toContain('290 秒');
    expect(estimate.gapLow?.en).toContain('10 s short of it');
  });
});
