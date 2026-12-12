import { describe, expect, it } from 'vitest';
import type { PacketHop, PacketTrace } from '../../src/types/simulation';
import { handshakeNumbers } from '../components/stateAtStep';
import { afterEach, beforeEach, vi } from 'vitest';
import { simHarness } from '../networking/simHarness';
import { tcpHandshakeLessonActions } from '../networking/tcpHandshakeChallenges';
import {
  deriveNodeStates,
  handshakeSegmentNumbers,
  shownHandshakeSegment,
  shownTeardownSegment,
  TCP_HANDSHAKE_DEMO_TOPOLOGY,
} from './TcpHandshakeDemo';

// Each segment is recorded like the lesson's: create, two ARP hops, a router
// forward, then the delivery (hop index 4).
function segment(packetId: string, label: string, src: string, dst: string): PacketTrace {
  const events: PacketHop['event'][] = ['create', 'arp-request', 'arp-reply', 'forward', 'deliver'];
  return {
    packetId,
    label,
    srcNodeId: src,
    dstNodeId: dst,
    status: 'delivered',
    hops: events.map(
      (event, step) =>
        ({
          step,
          event,
          nodeId: step === 4 ? dst : src,
          nodeLabel: '',
          srcIp: '',
          dstIp: '',
          ttl: 64,
          protocol: 'TCP',
          timestamp: step,
        }) as PacketHop,
    ),
  };
}

const HANDSHAKE = [
  segment('syn', 'TCP SYN', 'client-1', 'server-1'),
  segment('synack', 'TCP SYN-ACK', 'server-1', 'client-1'),
  segment('ack', 'TCP ACK', 'client-1', 'server-1'),
];

const at = (traceId: string, step: number, status: 'paused' | 'done' = 'paused') =>
  deriveNodeStates(HANDSHAKE, traceId, step, status, true);

describe('TC-LESSON-TCP-STATES: the TCP states follow the step the learner is on', () => {
  it('before any step: CLOSED and LISTEN, even though the engine already holds the connection', () => {
    expect(at('syn', -1)).toEqual({ client: 'CLOSED', server: 'LISTEN' });
  });

  it('while the SYN is on its ARP hops, only the client has changed', () => {
    expect(at('syn', 2)).toEqual({ client: 'SYN_SENT', server: 'LISTEN' });
  });

  it('once the SYN is delivered, the server is SYN_RECEIVED', () => {
    expect(at('syn', 4)).toEqual({ client: 'SYN_SENT', server: 'SYN_RECEIVED' });
  });

  it('the client is ESTABLISHED only when the SYN-ACK reaches it', () => {
    expect(at('synack', 3)).toEqual({ client: 'SYN_SENT', server: 'SYN_RECEIVED' });
    expect(at('synack', 4)).toEqual({ client: 'ESTABLISHED', server: 'SYN_RECEIVED' });
  });

  it('both are ESTABLISHED after the final ACK is delivered, and when the trace has played through', () => {
    expect(at('ack', 3)).toEqual({ client: 'ESTABLISHED', server: 'SYN_RECEIVED' });
    expect(at('ack', 4)).toEqual({ client: 'ESTABLISHED', server: 'ESTABLISHED' });
    expect(at('ack', 4, 'done')).toEqual({ client: 'ESTABLISHED', server: 'ESTABLISHED' });
  });

  it('a teardown starts from an open connection', () => {
    const fin = [segment('fin', 'TCP FIN', 'client-1', 'server-1')];
    expect(deriveNodeStates(fin, 'fin', -1, 'paused', true)).toEqual({
      client: 'ESTABLISHED',
      server: 'ESTABLISHED',
    });
    expect(deriveNodeStates(fin, 'fin', 4, 'done', true)).toEqual({
      client: 'FIN_WAIT_1',
      server: 'CLOSE_WAIT',
    });
  });
});

describe('TC-356: the diagram says the telephone phrase of the segment being shown', () => {
  it('says nothing before the first step', () => {
    expect(shownHandshakeSegment(HANDSHAKE, 'syn', -1, 'paused')).toBeNull();
    expect(shownHandshakeSegment([], null, -1, 'idle')).toBeNull();
  });

  it('names SYN, SYN-ACK and ACK as each is stepped into or played through', () => {
    expect(shownHandshakeSegment(HANDSHAKE, 'syn', 0, 'paused')).toBe('syn');
    expect(shownHandshakeSegment(HANDSHAKE, 'synack', 2, 'running')).toBe('syn-ack');
    expect(shownHandshakeSegment(HANDSHAKE, 'ack', 4, 'done')).toBe('ack');
  });

  it('does not call a teardown ACK "let us talk"', () => {
    const teardown = [
      segment('fin', 'TCP FIN', 'client-1', 'server-1'),
      segment('finack', 'TCP ACK', 'server-1', 'client-1'),
    ];
    expect(shownHandshakeSegment(teardown, 'finack', 4, 'done')).toBeNull();
  });
});

describe('TC-3172: the close message being shown, named for the explainer and the speech bubble', () => {
  const CLOSE = [
    segment('fin1', 'TCP FIN', 'client-1', 'server-1'),
    segment('ack1', 'TCP ACK', 'server-1', 'client-1'),
    segment('fin2', 'TCP FIN', 'server-1', 'client-1'),
    segment('ack2', 'TCP ACK', 'client-1', 'server-1'),
  ];

  it('names nothing before the first step of the close', () => {
    expect(shownTeardownSegment(CLOSE, 'fin1', -1, 'paused')).toBeNull();
  });

  it('names FIN, ACK, FIN, ACK in turn as each is stepped into or played through', () => {
    expect(shownTeardownSegment(CLOSE, 'fin1', 0, 'paused')).toBe('fin');
    expect(shownTeardownSegment(CLOSE, 'ack1', 2, 'running')).toBe('fin-ack');
    expect(shownTeardownSegment(CLOSE, 'fin2', 4, 'done')).toBe('server-fin');
    expect(shownTeardownSegment(CLOSE, 'ack2', 4, 'done')).toBe('last-ack');
  });

  it('names nothing for a handshake message', () => {
    expect(shownTeardownSegment(HANDSHAKE, 'ack', 4, 'done')).toBeNull();
  });
});

// TC-706: localSeq is one more than the SYN's SEQ, and the lesson says why.
describe('the handshake numbers the lesson explains (TC-706)', () => {
  it('reads the SYN and SYN-ACK sequence numbers back from the connection', () => {
    expect(handshakeNumbers({ localSeq: 1001, remoteSeq: 5001 })).toEqual({
      synSeq: 1000,
      localSeq: 1001,
      synAckSeq: 5000,
      remoteSeq: 5001,
    });
  });
});

describe('TC-3470: an end changes only once a message has reached it, also when it is shown whole', () => {
  it('with the exchange recorded and nothing selected, nothing has happened yet', () => {
    expect(deriveNodeStates(HANDSHAKE, null, -1, 'idle', true)).toEqual({
      client: 'CLOSED',
      server: 'LISTEN',
    });
  });

  it('a SYN shown whole counts only once its marker has come to rest', () => {
    expect(deriveNodeStates(HANDSHAKE, 'syn', -1, 'paused', true, false)).toEqual({
      client: 'CLOSED',
      server: 'LISTEN',
    });
    expect(deriveNodeStates(HANDSHAKE, 'syn', -1, 'paused', true, true)).toEqual({
      client: 'SYN_SENT',
      server: 'SYN_RECEIVED',
    });
  });
});

describe('TC-3471: each handshake message carries the numbers RFC 9293 gives it', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads SYN seq=x, SYN-ACK seq=y ack=x+1, ACK seq=x+1 ack=y+1 from the connection', () => {
    expect(handshakeSegmentNumbers({ localSeq: 1001, remoteSeq: 5001 })).toEqual({
      syn: { seq: 1000 },
      'syn-ack': { seq: 5000, ack: 1001 },
      ack: { seq: 1001, ack: 5001 },
    });
  });

  it('and they are the numbers on the segments the engine delivered', async () => {
    const harness = simHarness(TCP_HANDSHAKE_DEMO_TOPOLOGY);
    const actions = tcpHandshakeLessonActions(harness.engine);
    await actions.connect();
    const numbers = handshakeSegmentNumbers(harness.engine.getTcpConnections()[0]!);
    const carried = [0, 1, 2].map((index) => {
      actions.playSegment(index);
      vi.advanceTimersByTime(60_000);
      const segment = harness.state().selectedPacket!.frame.payload.payload as {
        seq: number;
        ack: number;
      };
      return { seq: segment.seq, ack: segment.ack };
    });
    expect(carried[0]!.seq).toBe(numbers.syn.seq);
    expect(carried[1]).toEqual(numbers['syn-ack']);
    expect(carried[2]).toEqual(numbers.ack);
  });

  it('right after "Start a connection" no message is selected, so none is shown', async () => {
    const harness = simHarness(TCP_HANDSHAKE_DEMO_TOPOLOGY);
    await tcpHandshakeLessonActions(harness.engine).connect();
    expect(harness.state().traces).toHaveLength(3);
    expect(harness.state().currentTraceId).toBeNull();
  });
});
