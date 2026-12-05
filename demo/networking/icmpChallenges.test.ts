/**
 * TC-2882 / TC-3060 / TC-3061: the ICMP lesson's challenges (REQ-449) are
 * reached only by what the simulation engine did with the learner's own send
 * (destination, TTL, size): which device answered Host A, from which address,
 * and with which ICMP message. The situations the page steps through never count.
 */
import { describe, expect, it } from 'vitest';
import {
  icmpChallenges,
  icmpLessonActions,
  icmpObservation,
  type IcmpOwnSend,
} from './icmpChallenges';
import {
  ICMP_ABSENT_IP,
  ICMP_CASES,
  ICMP_TARGET_IP,
  ICMP_UNROUTED_IP,
  icmpTopology,
} from './icmpLesson';
import { simHarness } from './simHarness';

function lesson() {
  const harness = simHarness(icmpTopology());
  const actions = icmpLessonActions(harness.engine, harness.topology);
  let ownSendId: string | null = null;
  const challenges = () =>
    icmpChallenges(icmpObservation(harness.state(), harness.topology, ownSendId));
  const byId = (id: string) => challenges().find((c) => c.id === id)!;
  return {
    challenges,
    byId,
    send: actions.send,
    /** What the page does: remember the id of the trace the own send returned. */
    sendOwn: async (own: IcmpOwnSend) => {
      const trace = await actions.sendOwn(own);
      ownSendId = trace?.packetId ?? null;
      return trace;
    },
  };
}

const small = (dstIp: string, ttl: number): IcmpOwnSend => ({ dstIp, ttl, big: false });

describe('TC-2882: the ICMP challenges are reached only by what the engine sent back to Host A', () => {
  it('none is reached before a send, nor by the echo reply from Host B', async () => {
    const scene = lesson();
    expect(scene.challenges().map((c) => [c.id, c.reached])).toEqual([
      ['second-router', false],
      ['farther-router', false],
      ['carries-number', false],
    ]);
    await scene.sendOwn(small(ICMP_TARGET_IP, 64));
    expect(scene.challenges().every((c) => !c.reached)).toBe(true);
  });

  it('farther-router: R2 answers the unrouted address with TTL 3; TTL 2 draws Time Exceeded instead', async () => {
    const scene = lesson();
    await scene.sendOwn(small(ICMP_UNROUTED_IP, 2));
    expect(scene.byId('farther-router').reached).toBe(false);
    await scene.sendOwn(small(ICMP_UNROUTED_IP, 3));
    const reached = scene.byId('farther-router');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain(
      'R2 answered from 10.0.1.2 with Destination Unreachable, network unreachable (type 3, code 0)',
    );
    expect(reached.why.en).toContain('Your TTL 3 lasted past R1');
    expect(reached.why.ja).toContain(
      'R2 が 10.0.1.2 から Destination Unreachable（ネットワーク到達不能、タイプ 3、コード 0）',
    );
  });

  it('farther-router: the absent host draws host unreachable (type 3, code 1) from R2', async () => {
    const scene = lesson();
    await scene.sendOwn(small(ICMP_ABSENT_IP, 64));
    const reached = scene.byId('farther-router');
    expect(reached.reached).toBe(true);
    expect(reached.why.ja).toContain('ホスト到達不能、タイプ 3、コード 1');
  });

  it('carries-number: 1,500 bytes with DF draw “fragmentation needed” with MTU 1400; with TTL 1 they do not', async () => {
    const scene = lesson();
    await scene.sendOwn({ dstIp: ICMP_TARGET_IP, ttl: 1, big: true });
    expect(scene.byId('carries-number').reached).toBe(false);
    await scene.sendOwn({ dstIp: ICMP_TARGET_IP, ttl: 64, big: true });
    const reached = scene.byId('carries-number');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('R1 (10.0.0.1) answered type 3, code 4');
    expect(reached.why.en).toContain('MTU, 1400');
    expect(reached.why.ja).toContain('MTU 1400');
  });
});

describe('TC-3060: the situations the page steps through never reach an ICMP challenge', () => {
  it('stepping all five situations reaches nothing', async () => {
    const scene = lesson();
    for (const situation of ICMP_CASES) {
      await scene.send(situation.id);
      expect(scene.challenges().filter((c) => c.reached)).toEqual([]);
    }
  });

  it('a situation sent after a reaching own send is what is on screen, so it is no longer credited', async () => {
    const scene = lesson();
    await scene.sendOwn(small(ICMP_UNROUTED_IP, 3));
    expect(scene.byId('farther-router').reached).toBe(true);
    await scene.send('no-route');
    expect(scene.byId('farther-router').reached).toBe(false);
  });
});

describe('TC-3061: second-router is reached only when the learner’s TTL runs out at R2', () => {
  it('TTL 2 draws Time Exceeded from R2; TTL 1 draws it from R1 (near miss)', async () => {
    const scene = lesson();
    await scene.sendOwn(small(ICMP_TARGET_IP, 1));
    expect(scene.byId('second-router').reached).toBe(false);
    await scene.sendOwn(small(ICMP_TARGET_IP, 2));
    const reached = scene.byId('second-router');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('You sent with TTL 2. R1 took 1 off');
    expect(reached.why.en).toContain('answered from 10.0.1.2 with Time Exceeded (type 11, code 0)');
    expect(reached.why.ja).toContain('TTL 2 で送りました。R1 は TTL を 1 減らして');
  });
});
