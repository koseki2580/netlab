/**
 * TC-3565: where a session of the Session Inspector lesson ends (REQ-652),
 * read from the packets the engine sent under the failures the learner set.
 */
import { describe, expect, it } from 'vitest';
import { EMPTY_FAILURE_STATE, type FailureState } from '../../src/types/failure';
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import { packetEnd } from '../../src/types/simulation';
import { simHarness } from '../networking/simHarness';
import { SESSION_DEMO_TOPOLOGY } from './SessionDemo';
import { sessionEnd, sessionRequest, sessionResponse, sessionWhy } from './sessionLesson';

const newest = (engine: SimulationEngine) => {
  const { traces } = engine.getState();
  return traces[traces.length - 1]!;
};

async function exchange(down: Partial<FailureState> = {}) {
  const { engine, topology } = simHarness(SESSION_DEMO_TOPOLOGY);
  const failure = { ...EMPTY_FAILURE_STATE, ...down };
  await engine.send(sessionRequest(topology, 's1')!, failure);
  const request = newest(engine);
  if (request.status !== 'delivered') return { request, response: null };
  await engine.send(sessionResponse(topology, 's1')!, failure);
  return { request, response: newest(engine) };
}

describe('TC-3565: the session’s end is read from its two traces', () => {
  it('nothing down: the request arrives and the response comes back', async () => {
    const { request, response } = await exchange();
    expect(sessionEnd(request, response)).toBe('both');
    expect(packetEnd(response!)!.nodeId).toBe('client');
  });

  it('R2 down: the request is lost, and the why names the device and that no response was sent', async () => {
    const { request, response } = await exchange({ downNodeIds: new Set(['r2']) });
    expect(sessionEnd(request, response)).toBe('request-lost');
    const why = sessionWhy(request, response, SESSION_DEMO_TOPOLOGY);
    expect(why.en).toContain('R2');
    expect(why.en).toContain('no response');
    expect(why.ja).toContain('R2');
    // R2 is off, so it answers no ARP: R1 keeps the request (REQ-742).
    expect(packetEnd(request)).toMatchObject({ nodeLabel: 'R1', reason: 'arp-no-reply' });
    expect(why.en).toContain('R2 is off and did not answer');
    expect(why.ja).toContain('R2 は止まっていて答えませんでした');
  });

  it('the Client down: nothing leaves it', async () => {
    const { request, response } = await exchange({ downNodeIds: new Set(['client']) });
    expect(sessionEnd(request, response)).toBe('nothing');
  });

  it.each([
    ['e1', 'nothing', 'at Client'],
    ['e2', 'request-lost', 'at R1 (it has no way on'],
    // R2's default route points back at R1, so the packet goes round until its TTL is gone.
    ['e3', 'request-lost', 'its TTL ran out'],
  ])('link %s down: %s', async (edge, end, words) => {
    const { request, response } = await exchange({ downEdgeIds: new Set([edge]) });
    expect(sessionEnd(request, response)).toBe(end);
    expect(sessionWhy(request, response).en).toContain(words);
  });
});
