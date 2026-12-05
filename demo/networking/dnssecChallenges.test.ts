/** REQ-449, REQ-450 — the DNSSEC lesson's challenges, checked by the validation model (TC-3110). */
import { describe, expect, it } from 'vitest';
import { DEFAULT_NOW_DAY, validate, type ScenarioId } from './dnssec';
import { LAST_SECURE_DAY, dnssecChallenges, type DnssecExplore } from './dnssecChallenges';

const NONE: Record<ScenarioId, boolean> = {
  secure: false,
  tampered: false,
  'no-ds': false,
  expired: false,
};
/** The page's initial settings, after revealing its first scenario. */
const START: DnssecExplore = {
  scenario: 'tampered',
  revealed: { ...NONE, tampered: true },
  nowDay: DEFAULT_NOW_DAY,
};
const onClock = (nowDay: number): DnssecExplore => ({
  scenario: 'expired',
  revealed: { ...NONE, expired: true },
  nowDay,
});
const byId = (state: DnssecExplore, id: string) =>
  dnssecChallenges(state).find((c) => c.id === id)!;

describe('TC-3110: the DNSSEC challenges are reached only by the settings the validator model accepts', () => {
  it('none is reached in the initial state, nor on the old signature at day 40', () => {
    expect(dnssecChallenges(START).map((c) => c.reached)).toEqual([false, false, false]);
    expect(dnssecChallenges(onClock(DEFAULT_NOW_DAY)).map((c) => c.reached)).toEqual([
      false,
      false,
      false,
    ]);
  });

  it('last-secure-day: day 30 is reached; day 29 (still Secure, not the last) and day 31 (Bogus) are not', () => {
    const reached = byId(onClock(30), 'last-secure-day');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('days 1–30');
    expect(reached.why.en).toContain('On day 31');
    expect(reached.why.ja).toContain('1〜30 日目');
    expect(validate('expired', 29).verdict).toBe('secure');
    expect(byId(onClock(29), 'last-secure-day').reached).toBe(false);
    expect(byId(onClock(31), 'last-secure-day').reached).toBe(false);
    // The same day without having revealed the old-signature scenario does not count.
    expect(byId({ ...onClock(30), revealed: NONE }, 'last-secure-day').reached).toBe(false);
  });

  it('stops-early: day 0 stops at step 2, not yet valid; day 40 stops at step 6 and is a near miss', () => {
    const reached = byId(onClock(0), 'stops-early');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('step 2 fails');
    expect(reached.why.en).toContain('steps 3–6 are never checked');
    expect(reached.why.ja).toContain('手順 2 が不合格');
    expect(byId(onClock(DEFAULT_NOW_DAY), 'stops-early').reached).toBe(false);
    expect(byId(onClock(1), 'stops-early').reached).toBe(false);
  });

  it('unverified-answer: revealing "No DS" is reached; selecting it unrevealed, or a Bogus scenario, is not', () => {
    const noDs: DnssecExplore = {
      ...START,
      scenario: 'no-ds',
      revealed: { ...START.revealed, 'no-ds': true },
    };
    const reached = byId(noDs, 'unverified-answer');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('stops at step 4');
    expect(reached.why.en).toContain('192.0.2.10 with rcode NOERROR, AD flag not set');
    expect(byId({ ...START, scenario: 'no-ds' }, 'unverified-answer').reached).toBe(false);
    expect(byId(onClock(DEFAULT_NOW_DAY), 'unverified-answer').reached).toBe(false);
  });
});

describe('TC-3110: the last-Secure-day estimate is the model’s last Secure day', () => {
  it('the estimate value is 30, the day the reaching test uses, and day 31 is Bogus', () => {
    const estimate = byId(START, 'last-secure-day').estimate!;
    expect(estimate.value).toBe(LAST_SECURE_DAY);
    expect(LAST_SECURE_DAY).toBe(30);
    expect(validate('expired', LAST_SECURE_DAY).verdict).toBe('secure');
    expect(validate('expired', LAST_SECURE_DAY + 1).verdict).toBe('bogus');
    expect(estimate.gapLow!.en).toContain('expiration day itself still counts');
  });
});
