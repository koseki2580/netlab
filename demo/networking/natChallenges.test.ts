/**
 * TC-2870: the NAT lesson's challenges (REQ-449) are reached only by what the
 * simulation engine did on the learner's sends: its trace and the router's
 * translation table. The engine runs headless here, driven the way the lesson
 * drives it.
 */
import { describe, expect, it } from 'vitest';
import { NAT_DEMO_TOPOLOGY } from '../simulation/natDemoTopology';
import {
  natChallenges,
  natConnectionsSeen,
  natInboundOutcome,
  natLessonActions,
  natObservation,
} from './natChallenges';
import { simHarness } from './simHarness';

/** The lesson with its four buttons: the page's own actions. */
function lesson() {
  const harness = simHarness(NAT_DEMO_TOPOLOGY);
  const actions = natLessonActions(harness.sendPacket);
  const challenges = () => natChallenges(natObservation(harness.state(), harness.topology));
  const byId = (id: string) => challenges().find((c) => c.id === id)!;
  return {
    byId,
    challenges,
    harness,
    ...actions,
    /** The reply button for the connection the Internet Host saw on this outside port. */
    replyTo: async (port: number) => {
      const connection = natConnectionsSeen(harness.state()).find((c) => c.seen.port === port);
      if (!connection) throw new Error(`no reply button for port ${port}`);
      await actions.sendReply(connection);
    },
  };
}

describe('TC-2870: the NAT challenges are reached only by what the engine did on the learner’s sends', () => {
  it('none is reached before anything is sent', () => {
    expect(
      lesson()
        .challenges()
        .map((c) => [c.id, c.reached]),
    ).toEqual([
      ['reply-shared', false],
      ['forward-in', false],
    ]);
  });

  it('reply-shared: A and B send, the reply reaches B by the port the router gave B', async () => {
    const scene = lesson();
    await scene.sendFromA();
    await scene.sendFromB();
    expect(scene.byId('reply-shared').reached).toBe(false);
    await scene.replyTo(1025);
    const reached = scene.byId('reply-shared');
    expect(reached.reached).toBe(true);
    // The engine's table: A got outside port 1024, B 1025, both on 203.0.113.1.
    expect(reached.why.en).toContain('203.0.113.1:1025');
    expect(reached.why.en).toContain('192.168.1.20:54322');
    expect(reached.why.en).toContain('192.168.1.10:54321 ↔ 203.0.113.1:1024');
    expect(reached.why.ja).toContain('ポート 1025');
  });

  it('reply-shared is not reached when B sends alone, nor when the reply goes to A', async () => {
    const alone = lesson();
    await alone.sendFromB();
    await alone.replyTo(1024);
    expect(alone.byId('reply-shared').reached).toBe(false);

    const toA = lesson();
    await toA.sendFromB();
    await toA.sendFromA();
    await toA.replyTo(1025);
    expect(toA.byId('reply-shared').reached).toBe(false);
  });

  it('forward-in: a packet from outside to port 8080 reaches Client A by the forwarding rule', async () => {
    const scene = lesson();
    await scene.sendInbound(8080);
    const reached = scene.byId('forward-in');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('203.0.113.1:8080');
    expect(reached.why.en).toContain('192.168.1.10:80');
    expect(reached.why.en).toContain('Client A');
    expect(reached.why.ja).toContain('192.168.1.10:80');
  });

  it('forward-in is not reached by the reply that comes in to Client A', async () => {
    const scene = lesson();
    await scene.sendFromA();
    await scene.replyTo(1024);
    expect(scene.byId('forward-in').reached).toBe(false);
  });
});

describe('TC-3050: reply-shared counts only the trace of the learner’s last send (regression)', () => {
  it('a reply sent to B while B was alone, picked in the timeline after A has sent, is not reached', async () => {
    const scene = lesson();
    await scene.sendFromB();
    await scene.replyTo(1024);
    const replyId = scene.harness.state().currentTraceId!;
    await scene.sendFromA();
    scene.harness.engine.selectTrace(replyId);
    expect(scene.byId('reply-shared').reached).toBe(false);
  });

  it('a reply to B sent after A has sent is reached, and picking an older trace afterwards shows it no more', async () => {
    const scene = lesson();
    await scene.sendFromA();
    const firstId = scene.harness.state().currentTraceId!;
    await scene.sendFromB();
    await scene.replyTo(1025);
    expect(scene.byId('reply-shared').reached).toBe(true);
    scene.harness.engine.selectTrace(firstId);
    expect(scene.byId('reply-shared').reached).toBe(false);
  });
});

describe('TC-3051: the reply answers the connection the learner picks, by the port the Internet Host saw', () => {
  it('there is one reply per connection seen, by outside port, and none before a send', async () => {
    const scene = lesson();
    expect(natConnectionsSeen(scene.harness.state())).toEqual([]);
    await scene.sendFromA();
    await scene.sendFromB();
    await scene.sendFromA();
    const seen = natConnectionsSeen(scene.harness.state());
    expect(seen.map((c) => `${c.seen.ip}:${c.seen.port}`)).toEqual([
      '203.0.113.1:1024',
      '203.0.113.1:1025',
    ]);
    expect(seen.map((c) => `${c.serverIp}:${c.serverPort}`)).toEqual([
      '198.51.100.10:80',
      '198.51.100.10:80',
    ]);
  });

  it('with A on 1024 and B on 1025, the reply to 1024 reaches A (near miss), the reply to 1025 reaches B', async () => {
    const scene = lesson();
    await scene.sendFromA();
    await scene.sendFromB();
    await scene.replyTo(1024);
    const toA = scene.harness.state().traces.slice(-1)[0]!;
    expect(toA.status).toBe('delivered');
    expect(toA.hops.slice(-1)[0]!.nodeId).toBe('client-1');
    expect(scene.byId('reply-shared').reached).toBe(false);
    await scene.replyTo(1025);
    expect(scene.harness.state().traces.slice(-1)[0]!.hops.slice(-1)[0]!.nodeId).toBe('client-2');
    expect(scene.byId('reply-shared').reached).toBe(true);
  });

  it('when B sent first, B holds 1024: the port, not the order, decides', async () => {
    const scene = lesson();
    await scene.sendFromB();
    await scene.sendFromA();
    await scene.replyTo(1024);
    const reached = scene.byId('reply-shared');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('203.0.113.1:1024');
  });
});

describe('TC-3052: a packet from outside gets in only on the port R-Edge forwards', () => {
  it('to port 80 or to A’s reply port 1024 it is dropped (no translation) and not reached; to 8080 it is', async () => {
    const scene = lesson();
    await scene.sendFromA();
    for (const port of [80, 1024] as const) {
      await scene.sendInbound(port);
      const trace = scene.harness.state().traces.slice(-1)[0]!;
      expect(trace.status).toBe('dropped');
      expect(trace.hops.slice(-1)[0]!.reason).toBe('no-nat-entry');
      expect(scene.byId('forward-in').reached).toBe(false);
    }
    await scene.sendInbound(8080);
    expect(scene.byId('forward-in').reached).toBe(true);
  });
});

/** REQ-480 — a send from outside says who sent it and what R-Edge did with it. */
describe('TC-3190: from a new port, a send to A’s reply port is dropped, and the outcome says why', () => {
  it('names the sender, the row’s other side, and says dropped, in English and Japanese', async () => {
    const scene = lesson();
    await scene.sendFromA();
    await scene.sendInbound(1024);
    const trace = scene.harness.state().traces.slice(-1)[0]!;
    expect(trace.status).toBe('dropped');
    const outcome = natInboundOutcome(scene.harness.state())!;
    expect(outcome.result).toBe('dropped');
    expect(outcome.text.en).toContain('No row for 198.51.100.10:55000 → 203.0.113.1:1024');
    expect(outcome.text.en).toContain('only lets in replies from 198.51.100.10:80');
    expect(outcome.text.en).toContain('Dropped');
    expect(outcome.text.ja).toContain('198.51.100.10:55000 → 203.0.113.1:1024');
    expect(outcome.text.ja).toContain('198.51.100.10:80');
    expect(outcome.text.ja).toContain('捨てました');
  });
});

describe('TC-3191: from the port the row expects, the same send gets in as a reply', () => {
  it('is delivered to Client A, put back to 192.168.1.10:54321, and does not count as forwarding', async () => {
    const scene = lesson();
    await scene.sendFromA();
    await scene.sendInbound(1024, 80);
    const trace = scene.harness.state().traces.slice(-1)[0]!;
    expect(trace.status).toBe('delivered');
    expect(trace.hops.slice(-1)[0]!.nodeId).toBe('client-1');
    const outcome = natInboundOutcome(scene.harness.state())!;
    expect(outcome.result).toBe('reply');
    expect(outcome.text.en).toContain('198.51.100.10:80 → 203.0.113.1:1024');
    expect(outcome.text.en).toContain('192.168.1.10:54321');
    expect(outcome.text.en).toContain('Client A');
    expect(outcome.text.ja).toContain('192.168.1.10:54321');
    expect(scene.byId('forward-in').reached).toBe(false);
  });
});

describe('TC-3192: with no row and no rule a send is dropped; on the forwarded port it is let in', () => {
  it('to 80: no row and no forwarding rule; to 8080: let in by the rule', async () => {
    const scene = lesson();
    await scene.sendInbound(80);
    const dropped = natInboundOutcome(scene.harness.state())!;
    expect(dropped.result).toBe('dropped');
    expect(dropped.text.en).toContain('No row for 198.51.100.10:55000 → 203.0.113.1:80');
    expect(dropped.text.en).toContain('no port-forwarding rule for port 80');
    expect(dropped.text.ja).toContain('ポートフォワード');
    await scene.sendInbound(8080);
    const forwarded = natInboundOutcome(scene.harness.state())!;
    expect(forwarded.result).toBe('forwarded');
    expect(forwarded.text.en).toContain('port-forwarding rule for port 8080');
    expect(forwarded.text.en).toContain('192.168.1.10:80');
    expect(forwarded.text.ja).toContain('192.168.1.10:80');
  });
});

describe('TC-3193: the inbound trace is named by where it was addressed; only an inbound send has an outcome', () => {
  it('is named TCP SYN to 203.0.113.1:1024, and a send out leaves no inbound outcome', async () => {
    const scene = lesson();
    expect(natInboundOutcome(scene.harness.state())).toBeNull();
    await scene.sendInbound(1024);
    expect(scene.harness.state().traces.slice(-1)[0]!.label).toBe('TCP SYN to 203.0.113.1:1024');
    await scene.sendFromA();
    expect(natInboundOutcome(scene.harness.state())).toBeNull();
  });
});
