/** REQ-449 — the route-reflector lesson's challenges (TC-2648). */
import { describe, expect, it } from 'vitest';
import { fullMeshSessions } from './routeReflector';
import {
  routeReflectorChallenges,
  type RouteReflectorChallengeState,
} from './routeReflectorChallenges';

/** The lesson's state when the challenges first appear. */
const INITIAL: RouteReflectorChallengeState = { n: 10, scenario: 'one-rr', clients: ['A', 'C'] };

const challenge = (state: RouteReflectorChallengeState, id: string) =>
  routeReflectorChallenges(state).find((c) => c.id === id)!;

describe('TC-2648: the route-reflector challenges are reached only by settings the model confirms', () => {
  it('none is reached in the lesson’s initial state', () => {
    expect(routeReflectorChallenges(INITIAL).map((c) => c.reached)).toEqual([false, false, false]);
  });

  it('mesh-over-100: 15 routers (105 sessions) is the fewest; 14 and 16 are not', () => {
    const at = (n: number) => challenge({ ...INITIAL, n }, 'mesh-over-100');
    expect(at(15).reached).toBe(true);
    expect(at(14).reached).toBe(false);
    expect(at(16).reached).toBe(false);
    expect(at(15).why.en).toContain(String(fullMeshSessions(15)));
    expect(at(15).why.ja).toContain(String(fullMeshSessions(14)));
    expect(at(15).goal.ja).toContain('いちばん少ないルータ台数');
  });

  it('route-comes-back: two reflectors with separate cluster IDs, not a shared one or none', () => {
    const at = (scenario: RouteReflectorChallengeState['scenario']) =>
      challenge({ ...INITIAL, scenario }, 'route-comes-back');
    expect(at('two-rr-split').reached).toBe(true);
    expect(at('two-rr-same').reached).toBe(false);
    expect(at('plain').reached).toBe(false);
    expect(at('two-rr-split').why.en).toContain('ORIGINATOR_ID 10.0.0.1');
    expect(at('two-rr-split').why.ja).toContain('2 個のコピー');
    expect(at('two-rr-split').goal.ja).not.toContain('ORIGINATOR_ID');
  });
});

describe('TC-2701: the non-client challenge is reached only when B stays a reflector and neither A nor C is its client', () => {
  it('both non-clients reach it; one client, or a plain B, does not', () => {
    const at = (clients: RouteReflectorChallengeState['clients']) =>
      challenge({ ...INITIAL, clients }, 'non-client-stops');
    expect(at([]).reached).toBe(true);
    expect(at(['A']).reached).toBe(false);
    expect(at(['C']).reached).toBe(false);
    // A plain B also stops the route, but the goal keeps B a reflector.
    expect(
      challenge({ ...INITIAL, scenario: 'plain', clients: [] }, 'non-client-stops').reached,
    ).toBe(false);
    expect(at([]).why.en).toContain('to its clients only');
    expect(at([]).why.ja).toContain('クライアントにしか渡しません');
  });
});

describe('TC-2724: the mesh-over-100 challenge asks for an estimate in routers, valued by the session count', () => {
  it('its value is the 15 routers that reach it; the two design challenges ask for none', () => {
    const [mesh, nonClient, comesBack] = routeReflectorChallenges(INITIAL);
    expect(mesh!.estimate).toMatchObject({ unit: { en: 'routers' }, value: 15, tolerance: 0 });
    expect(challenge({ ...INITIAL, n: mesh!.estimate!.value }, 'mesh-over-100').reached).toBe(true);
    // Counting n × (n − 1) without halving lands at 11 routers.
    expect(mesh!.estimate!.gap.en).toContain('11');
    expect(mesh!.estimate!.gap.ja).toContain('2 で割');
    expect(nonClient!.estimate).toBeUndefined();
    expect(comesBack!.estimate).toBeUndefined();
  });
});

describe('TC-2817: the mesh estimate asks for routers and explains a low and a high miss', () => {
  const estimate = challenge(INITIAL, 'mesh-over-100').estimate!;
  it('asks for the fewest routers over 100 sessions', () => {
    expect(estimate.question?.ja).toBe(
      'まず予想：フルメッシュの iBGP セッションが 100 を超える、いちばん少ないルータ台数は何台？',
    );
  });
  it('a low estimate is told that 14 routers have only 91 sessions, and where forgetting to halve stops', () => {
    expect(estimate.gapLow?.ja).toContain('14 台は 91 本で、まだ 100 を超えません');
    expect(estimate.gapLow?.ja).toContain('11 台');
    expect(estimate.gapLow?.en).toContain('14 routers have 91 sessions');
  });
  it('a high estimate is told that 15 routers already have 105', () => {
    expect(estimate.gapHigh?.ja).toContain('15 台ですでに 105 本');
    expect(estimate.gapHigh?.en).toContain('16 routers have 120');
  });
});
