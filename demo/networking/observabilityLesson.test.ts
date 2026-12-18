import { describe, expect, it } from 'vitest';
import { enrichTopology } from '../../src/cli/runtime';
import { HookEngine } from '../../src/hooks/HookEngine';
import { MainThreadEngine } from '../../src/simulation/worker/MainThreadEngine';
import {
  OBSERVABILITY_START,
  buildTopology,
  observabilityChallenges,
  sendBatch,
  type ObservabilitySettings,
} from './observabilityLesson';

async function run(change: Partial<ObservabilitySettings> = {}) {
  const settings = { ...OBSERVABILITY_START, ...change };
  const engine = new MainThreadEngine(
    enrichTopology(buildTopology(settings.rate)),
    new HookEngine(),
  );
  const result = await sendBatch(engine, settings);
  return {
    result,
    reached: observabilityChallenges(result)
      .filter((challenge) => challenge.reached)
      .map((challenge) => challenge.id),
  };
}

describe('TC-3620: NetFlow counts every packet; sFlow estimates from the ones it copied', () => {
  it('7 video packets and 1 query at 1 in 4: two records, samples 4 and 8, and no query seen', async () => {
    const { result } = await run();
    expect(result.records.map(({ flow, packets }) => [flow, packets])).toEqual([
      ['video', 7],
      ['dns', 1],
    ]);
    expect(result.samples.map(({ place, flow }) => [place, flow])).toEqual([
      [4, 'video'],
      [8, 'video'],
    ]);
    expect(result.estimate).toEqual({ video: 8, dns: 0 });
  });
  it('the query is seen when it is a packet SW1 copies, and then counts as four', async () => {
    const { result } = await run({ dnsAt: 4 });
    expect(result.estimate).toEqual({ video: 4, dns: 4 });
  });
  it('copying every packet makes the estimate exact', async () => {
    const { result } = await run({ rate: 1 });
    expect(result.estimate).toEqual({ video: 7, dns: 1 });
  });
  it('a second video connection has another source port, so it is a third record', async () => {
    const { result } = await run({ connections: 2 });
    expect(result.records).toHaveLength(3);
    expect(result.records.reduce((sum, record) => sum + record.packets, 0)).toBe(8);
  });
  it('a second run starts with empty caches', async () => {
    const engine = new MainThreadEngine(enrichTopology(buildTopology()), new HookEngine());
    await sendBatch(engine, OBSERVABILITY_START);
    const again = await sendBatch(engine, OBSERVABILITY_START);
    expect(again.records[0]!.packets).toBe(7);
    expect(again.samples.map(({ place }) => place)).toEqual([4, 8]);
  });
});

describe('TC-3621: the observability challenges are reached only by their setting', () => {
  it('none by the first run, nor before one', async () => {
    expect((await run()).reached).toEqual([]);
    expect(observabilityChallenges(null).some((challenge) => challenge.reached)).toBe(false);
  });
  it('each by its own setting', async () => {
    expect((await run({ dnsAt: 8 })).reached).toEqual(['see-query']);
    expect((await run({ connections: 2 })).reached).toEqual(['third-record']);
    expect((await run({ rate: 8, dnsAt: 8 })).reached).toEqual(['all-dns']);
  });
  it('copying more packets does not count as seeing the query cheaply', async () => {
    expect((await run({ rate: 2 })).reached).toEqual([]);
  });
});

describe('TC-3766: the samples are the packets SW1 itself copied', () => {
  it('at 1 in 4 and 1 in 2, SW1 is set to that rate and its traces mark exactly the sampled places', async () => {
    for (const [rate, places] of [
      [4, [4, 8]],
      [2, [2, 4, 6, 8]],
    ] as const) {
      const topology = buildTopology(rate);
      expect(topology.nodes.find((node) => node.id === 'switch-1')?.data.sflow?.rate).toBe(rate);
      const engine = new MainThreadEngine(enrichTopology(topology), new HookEngine());
      const result = await sendBatch(engine, { ...OBSERVABILITY_START, rate });
      const marked = engine
        .getState()
        .traces.filter((trace) =>
          trace.hops.some((hop) => hop.observabilityTrace?.kind === 'sflow:sampled'),
        ).length;
      expect(result.samples.map(({ place }) => place)).toEqual([...places]);
      expect(marked).toBe(places.length);
    }
  });
});
