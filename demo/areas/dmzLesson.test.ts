/** TC-3642: the zones lesson reads the routers crossed and the TTL from each trip's trace. */
import { describe, expect, it } from 'vitest';
import { simHarness } from '../networking/simHarness';
import { DMZ_DEMO_TOPOLOGY } from './DmzDemo';
import { DMZ_TRIPS, dmzAnswer, dmzPacket, dmzWhy } from './dmzLesson';

async function sendTrip(id: string) {
  const harness = simHarness(DMZ_DEMO_TOPOLOGY);
  const trip = DMZ_TRIPS.find((candidate) => candidate.id === id)!;
  await harness.sendPacket(dmzPacket(harness.topology, trip)!);
  const trace = harness.state().traces[harness.state().traces.length - 1]!;
  return { answer: dmzAnswer(trace, harness.topology), why: dmzWhy(trace, harness.topology)! };
}

describe('TC-3642: each trip between zones is answered by its trace', () => {
  it('Client → Web Server crosses FW-1 only, TTL 64 to 63', async () => {
    const { answer, why } = await sendTrip('client-web');
    expect(answer).toBe('fw-1');
    expect(why.en).toContain('it left with 64 and arrived with 63');
  });

  it('Internet → Web Server crosses FW-2 only', async () => {
    expect((await sendTrip('internet-web')).answer).toBe('fw-2');
  });

  it('Internet → Client crosses both, and the lesson says no rule stops it', async () => {
    const { answer, why } = await sendTrip('internet-client');
    expect(answer).toBe('both');
    expect(why.en).toContain('no rule is set');
    expect(why.ja).toContain('規則を設定していません');
  });
});
