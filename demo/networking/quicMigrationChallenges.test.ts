import { describe, expect, it } from 'vitest';
import { timeToFirstByte } from './quicMigration';
import {
  QM_RTT_MAX_MS,
  QM_RTT_MIN_MS,
  QM_RTT_STEP_MS,
  QM_SAVING_MS,
  quicMigrationChallenges,
  type QuicMigrationChallengeState,
} from './quicMigrationChallenges';

/** The page's controls when the challenges first appear. */
const INITIAL: QuicMigrationChallengeState = { rttMs: 60, method: 'GET' };

const byId = (state: QuicMigrationChallengeState, id: string) =>
  quicMigrationChallenges(state).find((c) => c.id === id)!;

describe('TC-2946: the QUIC 0-RTT challenges are reached by the RTT and method the model says', () => {
  it('none is reached with the controls as the lesson opens', () => {
    expect(quicMigrationChallenges(INITIAL).map((c) => [c.id, c.reached])).toEqual([
      ['zero-rtt-saving', false],
      ['no-zero-rtt-gain', false],
    ]);
  });

  it('zero-rtt-saving: GET at 150 ms saves 300 ms; 140 ms is one step short, and POST at 150 ms is not it', () => {
    const reached = byId({ rttMs: 150, method: 'GET' }, 'zero-rtt-saving');
    expect(reached.reached).toBe(true);
    // The model's first bytes: 3 × 150 for TCP + TLS, 1 × 150 for 0-RTT QUIC.
    expect(reached.why.en).toContain('3 × 150 = 450 ms');
    expect(reached.why.en).toContain('300 ms');
    expect(reached.why.en).toContain('at 140 ms it would save only 280 ms');
    expect(reached.why.ja).toContain('3 × 150 = 450 ms');
    expect(byId({ rttMs: 140, method: 'GET' }, 'zero-rtt-saving').reached).toBe(false);
    expect(byId({ rttMs: 160, method: 'GET' }, 'zero-rtt-saving').reached).toBe(false);
    expect(byId({ rttMs: 150, method: 'POST' }, 'zero-rtt-saving').reached).toBe(false);
  });

  it('no-zero-rtt-gain: POST makes 0-RTT QUIC wait for the handshake; GET at any RTT does not', () => {
    const reached = byId({ rttMs: 60, method: 'POST' }, 'no-zero-rtt-gain');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('both first bytes come at 120 ms');
    expect(reached.why.ja).toContain('120 ms');
    for (let rtt = QM_RTT_MIN_MS; rtt <= QM_RTT_MAX_MS; rtt += QM_RTT_STEP_MS) {
      expect(byId({ rttMs: rtt, method: 'GET' }, 'no-zero-rtt-gain').reached).toBe(false);
    }
  });
});

describe('TC-2947: the 0-RTT saving challenge asks for an estimate of the model’s smallest RTT', () => {
  it('the estimate is the smallest slider RTT the model says saves 300 ms, the RTT that reaches the goal', () => {
    const challenge = byId(INITIAL, 'zero-rtt-saving');
    const saving = (rtt: number) =>
      timeToFirstByte('tcp-tls', rtt).firstByteMs - timeToFirstByte('quic-0rtt', rtt).firstByteMs;
    const value = challenge.estimate!.value;
    expect(saving(value)).toBeGreaterThanOrEqual(QM_SAVING_MS);
    expect(saving(value - QM_RTT_STEP_MS)).toBeLessThan(QM_SAVING_MS);
    expect(value).toBe(150);
    expect(byId({ rttMs: value, method: 'GET' }, 'zero-rtt-saving').reached).toBe(true);
    expect(challenge.estimate!.tolerance).toBe(QM_RTT_STEP_MS);
    // The gap names the round trip a one-trip estimate (300 ms) misses: TCP's own handshake.
    expect(challenge.estimate!.gap.en).toContain('two round trips');
    expect(challenge.estimate!.gap.en).toContain('SYN / SYN-ACK');
    expect(challenge.estimate!.gap.ja).toContain('2 往復');
  });

  it('the no-gain challenge asks for no estimate: it is a make-it-happen goal', () => {
    expect(byId(INITIAL, 'no-zero-rtt-gain').estimate).toBeUndefined();
  });
});
