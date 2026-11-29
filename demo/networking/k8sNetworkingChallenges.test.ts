/** REQ-449 — the Kubernetes networking challenges, checked by the trace model (TC-2664). */
import { describe, expect, it } from 'vitest';
import { k8sNetworkingChallenges, type ExploreState } from './k8sNetworkingChallenges';

/** The explore card's initial state. */
const INITIAL: ExploreState = {
  target: 'node-port',
  entry: 'node-b',
  policy: 'Local',
  sourceGuess: null,
};

const challenge = (state: ExploreState, id: string) => {
  const found = k8sNetworkingChallenges(state).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-2664: the Kubernetes networking challenges are reached by the path the trace model says reaches them', () => {
  it('none is reached in the explore card’s initial state (NodePort, node-b, Local)', () => {
    expect(k8sNetworkingChallenges(INITIAL).map((c) => c.reached)).toEqual([false, false, false]);
  });

  it('health-503: Local entering node-a answers 503 and drops the request; Cluster has no health check', () => {
    const reached = challenge({ ...INITIAL, entry: 'node-a' }, 'health-503');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('503');
    expect(reached.why.en).toContain('dropped');
    expect(reached.why.en).toContain('200');
    expect(
      challenge({ ...INITIAL, entry: 'node-a', policy: 'Cluster' }, 'health-503').reached,
    ).toBe(false);
    expect(challenge({ ...INITIAL, entry: 'node-a', target: 'pod' }, 'health-503').reached).toBe(
      false,
    );
  });
});

describe('TC-2710: cluster-no-hop counts only when the learner also names the source the backend sees', () => {
  const noHop: ExploreState = { ...INITIAL, policy: 'Cluster' };

  it('Cluster entering node-b with 10.0.0.2 chosen is reached; the why names 10.0.0.2', () => {
    const reached = challenge({ ...noHop, sourceGuess: '10.0.0.2' }, 'cluster-no-hop');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('10.0.0.2');
    expect(reached.why.ja).toContain('10.0.0.2');
  });

  it('the right path with no choice, or with the client’s address chosen, is not reached', () => {
    expect(challenge(noHop, 'cluster-no-hop').reached).toBe(false);
    expect(challenge({ ...noHop, sourceGuess: '203.0.113.9' }, 'cluster-no-hop').reached).toBe(
      false,
    );
  });

  it('the source that the wrong path would show does not reach it either', () => {
    expect(
      challenge({ ...noHop, entry: 'node-a', sourceGuess: '10.0.0.1' }, 'cluster-no-hop').reached,
    ).toBe(false);
    expect(
      challenge({ ...noHop, target: 'cluster-ip', sourceGuess: '10.0.0.2' }, 'cluster-no-hop')
        .reached,
    ).toBe(false);
  });
});

describe('TC-2711: undone-elsewhere is reached by the one path where a node other than the backend’s undoes the reply and nothing hides the sender', () => {
  it('through the ClusterIP: node-a undoes the DNAT and the backend sees the client Pod', () => {
    const reached = challenge({ ...INITIAL, target: 'cluster-ip' }, 'undone-elsewhere');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('10.244.1.5');
    expect(reached.why.en).toContain('node-a');
    expect(reached.why.ja).toContain('10.244.1.5');
  });

  it('NodePort under Local on node-b keeps the sender but undoes on the backend’s node: not reached', () => {
    expect(challenge(INITIAL, 'undone-elsewhere').reached).toBe(false);
  });

  it('NodePort under Cluster on node-a undoes elsewhere but hides the sender; straight to the Pod nothing is undone', () => {
    expect(
      challenge({ ...INITIAL, policy: 'Cluster', entry: 'node-a' }, 'undone-elsewhere').reached,
    ).toBe(false);
    expect(challenge({ ...INITIAL, target: 'pod' }, 'undone-elsewhere').reached).toBe(false);
  });
});
