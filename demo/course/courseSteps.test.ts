import { describe, expect, it } from 'vitest';
import { COURSE_STEPS, type CourseLocale } from './courseSteps';

const LOCALES: CourseLocale[] = ['en', 'ja'];

describe('the getting-started course', () => {
  /** TC-118 — a beginner is never shown a step they cannot read. */
  it('says every step in both languages', () => {
    const missing: string[] = [];
    for (const step of COURSE_STEPS) {
      for (const locale of LOCALES) {
        const copy = step.copy[locale];
        for (const [field, value] of Object.entries(copy)) {
          const lines: readonly string[] = typeof value === 'string' ? [value] : value;
          if (lines.length === 0 || lines.some((line) => line.trim().length === 0)) {
            missing.push(`${step.id}.${locale}.${field}`);
          }
        }
      }
      // Japanese that is only English with the punctuation changed is not a
      // translation, so the two must actually differ.
      if (step.copy.ja.task === step.copy.en.task) missing.push(`${step.id}.ja.task-untranslated`);
    }
    expect(missing).toEqual([]);
  });

  /** TC-119 — every step's two named machines are in its own network. */
  it('names a sender and a destination that exist in each step', () => {
    const broken: string[] = [];
    for (const step of COURSE_STEPS) {
      const ids = new Set(step.topology.nodes.map((node) => node.id));
      if (!ids.has(step.from)) broken.push(`${step.id}: no ${step.from}`);
      if (!ids.has(step.to)) broken.push(`${step.id}: no ${step.to}`);
      const source = step.topology.nodes.find((node) => node.id === step.from);
      const destination = step.topology.nodes.find((node) => node.id === step.to);
      if (!source?.data.ip) broken.push(`${step.id}: ${step.from} has no address`);
      if (!destination?.data.ip) broken.push(`${step.id}: ${step.to} has no address`);
    }
    expect(broken).toEqual([]);
  });

  /**
   * TC-120 — the course grows. A course whose third network is no larger than
   * its first is a list, not a progression, and the progression is the point.
   */
  it('starts at two machines and adds to them', () => {
    const sizes = COURSE_STEPS.map((step) => step.topology.nodes.length);
    expect(sizes[0]).toBe(2);
    expect(Math.max(...sizes)).toBeGreaterThan(sizes[0] ?? 0);
    for (const [index, size] of sizes.entries()) {
      if (index === 0) continue;
      expect(size).toBeGreaterThanOrEqual(sizes[index - 1] ?? 0);
    }
  });

  /**
   * TC-121 — at least one step teaches a failure. Amended by REQ-586: it asks
   * where the packet stops instead of announcing the failure, which left the
   * learner nothing to find out.
   */
  it('includes a step whose packet is meant to fail, and asks where it stops', () => {
    const failing = COURSE_STEPS.filter((step) => step.expect === 'drop');
    expect(failing.length).toBeGreaterThan(0);
    for (const step of failing) {
      expect(step.predict?.judge.kind).toBe('ends-at');
      expect(step.copy.ja.task).not.toMatch(/失敗/);
      expect(step.copy.en.task).not.toMatch(/fail/i);
    }
  });
});

describe('what step 3 says, on the real simulator', () => {
  /**
   * TC-871 — the first send asks for PC-B's MAC: that question is copied to
   * PC-C, which throws it away, and the answer teaches the switch, so the
   * packet and every later send go to PC-B only, as TC-622's text says.
   */
  it('copies the question to PC-C once, and then sends to PC-B only', async () => {
    await import('../../src/layers/l2-datalink');
    await import('../../src/layers/l3-network');
    await import('../../src/layers/l7-application');
    const { HookEngine } = await import('../../src/hooks/HookEngine');
    const { SimulationEngine } = await import('../../src/simulation/SimulationEngine');
    const { buildUdpPacket } = await import('../../src/layers/l4-transport/udpPacketBuilder');
    const step = COURSE_STEPS.find((candidate) => candidate.id === 'three-machines')!;
    const ip = (id: string) => step.topology.nodes.find((node) => node.id === id)!.data.ip!;
    const engine = new SimulationEngine(step.topology, new HookEngine());
    // What the course's send button sends.
    const send = async () => {
      await engine.send(
        buildUdpPacket({
          srcNodeId: step.from,
          dstNodeId: step.to,
          srcIp: ip(step.from),
          dstIp: ip(step.to),
          srcPort: 40000,
          dstPort: 7,
          payload: { layer: 'raw', data: 'course' },
        }),
      );
      const traces = engine.getState().traces;
      return traces[traces.length - 1]!;
    };
    const copies = (trace: Awaited<ReturnType<typeof send>>) =>
      trace.hops.flatMap((hop) =>
        (hop.flood?.copies ?? []).map((copy) => [copy.toNodeId, copy.outcome, copy.reason]),
      );
    const first = await send();
    expect(first.status).toBe('delivered');
    // The question for PC-B's MAC is the one thing copied, on the first send.
    const arpCopies = first.hops.find((hop) => hop.event === 'arp-request')?.flood?.copies ?? [];
    expect(arpCopies.map((copy) => copy.toNodeId)).toEqual(['pc-c']);
    expect(copies(first)).toEqual([['pc-c', 'discarded', 'not-for-me']]);
    expect(copies(await send())).toEqual([]);
    // It loads the engine's layers itself, which takes a while beside other test files.
  }, 20_000);
});

/** The engine and a send as the course's button makes it, from `from` to `to`. */
async function courseEngine(step: (typeof COURSE_STEPS)[number]) {
  await import('../../src/layers/l2-datalink');
  await import('../../src/layers/l3-network');
  await import('../../src/layers/l7-application');
  const { HookEngine } = await import('../../src/hooks/HookEngine');
  const { SimulationEngine } = await import('../../src/simulation/SimulationEngine');
  const { buildUdpPacket } = await import('../../src/layers/l4-transport/udpPacketBuilder');
  const { protocolRegistry } = await import('../../src/registry/ProtocolRegistry');
  // The route table the page's provider computes from the routers' settings.
  const topology = {
    ...step.topology,
    routeTables: protocolRegistry.resolveRouteTable(step.topology),
  };
  const engine = new SimulationEngine(topology, new HookEngine());
  const ip = (id: string) => step.topology.nodes.find((node) => node.id === id)!.data.ip!;
  return async (from: string, to: string) => {
    await engine.send(
      buildUdpPacket({
        srcNodeId: from,
        dstNodeId: to,
        srcIp: ip(from),
        dstIp: ip(to),
        srcPort: 40000,
        dstPort: 7,
        payload: { layer: 'raw', data: 'course' },
      }),
    );
    const traces = engine.getState().traces;
    return traces[traces.length - 1]!;
  };
}

describe('steps 4 and 6 decide where the text says, on the real simulator', () => {
  /**
   * TC-3160 — step 4's text says PC-A compares the addresses and has nobody to
   * hand the packet to; the run says the same: nothing leaves PC-A.
   */
  it('step 4: PC-A sends nothing, and no switch is in the trace', async () => {
    const step = COURSE_STEPS.find((candidate) => candidate.id === 'another-network')!;
    const send = await courseEngine(step);
    const trace = await send(step.from, step.to);
    expect(trace.status).toBe('dropped');
    const last = trace.hops[trace.hops.length - 1]!;
    expect([last.nodeId, last.event, last.reason]).toEqual(['pc-a', 'drop', 'arp-no-reply']);
    expect(trace.hops.map((hop) => hop.nodeId)).not.toContain('sw-left');
  }, 20_000);

  /** TC-3163 — step 6's two ways light two different rows of the table. */
  it('step 6: each way uses its own row of the routing table', async () => {
    const step = COURSE_STEPS.find((candidate) => candidate.id === 'how-it-decides')!;
    const send = await courseEngine(step);
    const used = async (from: string, to: string) => {
      const trace = await send(from, to);
      expect(trace.status).toBe('delivered');
      return trace.hops.find((hop) => hop.routingDecision?.winner)?.routingDecision?.winner
        ?.destination;
    };
    const ways = (step.sends ?? []).map((way) => [way.from, way.to]);
    expect(ways).toEqual([
      ['pc-a', 'pc-d'],
      ['pc-d', 'pc-a'],
    ]);
    expect(await used('pc-a', 'pc-d')).toBe('192.168.1.0/24');
    expect(await used('pc-d', 'pc-a')).toBe('10.0.0.0/24');
  }, 20_000);
});
