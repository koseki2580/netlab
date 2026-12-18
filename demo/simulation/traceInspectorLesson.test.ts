/**
 * TC-3710: the trace inspector's answers (REQ-720) come from the engine's own
 * trace of the lesson's packet: the TTL the Server got, and whose MAC address
 * was the source of the frame it got.
 */
import { describe, expect, it } from 'vitest';
import { simHarness } from '../networking/simHarness';
import { STEP_SIM_TOPOLOGY, buildStepSimPacket } from './stepSimShared';
import { traceAnswers, traceWhy } from './traceInspectorLesson';

async function sentTrace() {
  const harness = simHarness(STEP_SIM_TOPOLOGY);
  await harness.sendPacket(buildStepSimPacket(harness.topology)!);
  return {
    trace: harness.state().traces[harness.state().traces.length - 1]!,
    topology: harness.topology,
  };
}

describe('TC-3710: the trace inspector answers from the trace', () => {
  it('has no answer before a packet is sent', () => {
    expect(traceAnswers(undefined, STEP_SIM_TOPOLOGY)).toEqual({ ttl: undefined, mac: undefined });
    expect(traceWhy(undefined, STEP_SIM_TOPOLOGY)).toBeUndefined();
  });

  it('answers TTL 61 at the Server and R-3’s MAC as the source', async () => {
    const { trace, topology } = await sentTrace();
    expect(traceAnswers(trace, topology)).toEqual({ ttl: '61', mac: 'r3' });
  });

  it('gives the TTL at each device and the MAC, in English and Japanese', async () => {
    const { trace, topology } = await sentTrace();
    const why = traceWhy(trace, topology)!;
    expect(why.en).toContain('TTL as each device got it: R-1 64, R-2 63, R-3 62, Server 61.');
    expect(why.en).toContain('The 3 routers each took 1 off');
    expect(why.en).toContain('00:00:00:03:00:01');
    expect(why.en).toContain('R-3');
    expect(why.ja).toContain('各機器に着いたときの TTL：R-1 64、R-2 63、R-3 62、Server 61。');
    expect(why.ja).toContain('00:00:00:03:00:01');
  });
});
