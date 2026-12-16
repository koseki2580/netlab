/** REQ-449, REQ-450 — the NETCONF lesson's challenges, checked by the netconf model (TC-3120, TC-3121). */
import { describe, expect, it } from 'vitest';
import {
  LONGEST_ROLLBACK_TIMEOUT_S,
  netconfChallenges,
  type NetconfChallengeState,
  confirmedFor,
  survivingTrials,
} from './netconfChallenges';

/** The lesson's controls as the reveal leaves them. */
const START: NetconfChallengeState = {
  method: 'netconf',
  description: 'uplink to core',
  addresses: { R1: '10.1.1.1/24', R2: '10.1.2.1/24', R3: '10.1.3.1/24' },
  mtus: { R1: '9000', R2: '10000', R3: '9000' },
  trial: 'shut-mgmt',
  timeoutS: 600,
};

const challenge = (state: Partial<NetconfChallengeState>, id: string) => {
  const found = netconfChallenges({ ...START, ...state }).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-3120: the NETCONF challenges are reached by the push and confirmed-commit settings the model says reach them', () => {
  it('none is reached as the reveal leaves the controls', () => {
    expect(netconfChallenges(START).map((c) => c.reached)).toEqual([false, false, false]);
  });

  it('consistent-none: all or none with R2 at MTU 10000 leaves all three unchanged; each router alone commits R1 and R3', () => {
    const reached = challenge({ method: 'netconf-all-or-none' }, 'consistent-none');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain("/interfaces/interface[name='eth1']/ipv4/mtu");
    expect(reached.why.en).toContain('R1 and R3');
    expect(reached.why.en).toContain('MTU 1500 / 1500 / 1500');
    expect(reached.why.ja).toContain('1500 / 1500 / 1500');
    // Near miss: each router on its own commits R1 and R3.
    expect(challenge({}, 'consistent-none').reached).toBe(false);
    // Near miss: all or none with R2 fixed commits all three.
    expect(
      challenge(
        { method: 'netconf-all-or-none', mtus: { R1: '9000', R2: '9000', R3: '9000' } },
        'consistent-none',
      ).reached,
    ).toBe(false);
    // Near miss: the CLI leaves R2 half-configured.
    expect(challenge({ method: 'cli' }, 'consistent-none').reached).toBe(false);
  });

  it('data-exists: R1’s new address 10.0.1.1 (any prefix) is data-exists; 10.0.1.2 is committed', () => {
    const addresses = { ...START.addresses, R1: '10.0.1.1/16' };
    const reached = challenge({ addresses }, 'data-exists');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('10.0.1.1/24');
    expect(reached.why.en).toContain("ipv4/address[ip='10.0.1.1']");
    expect(reached.why.ja).toContain('data-exists');
    expect(
      challenge({ addresses: { ...addresses, R1: '10.0.1.2/24' } }, 'data-exists').reached,
    ).toBe(false);
    // The CLI has no data-exists to show.
    expect(challenge({ addresses, method: 'cli' }, 'data-exists').reached).toBe(false);
  });

  it('rollback-reachable: the MTU change at 20 s rolls back; at 30 s it is confirmed; shutting eth0 is not it', () => {
    const reached = challenge({ trial: 'mtu', timeoutS: 20 }, 'rollback-reachable');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('at 20 s R2 restored MTU 1500');
    expect(reached.why.en).toContain('MTU stays at 9000');
    expect(reached.why.ja).toContain('20 秒後');
    expect(challenge({ trial: 'mtu', timeoutS: 30 }, 'rollback-reachable').reached).toBe(false);
    expect(challenge({ trial: 'mtu', timeoutS: 10 }, 'rollback-reachable').reached).toBe(false);
    expect(challenge({ trial: 'shut-mgmt', timeoutS: 20 }, 'rollback-reachable').reached).toBe(
      false,
    );
  });
});

describe('TC-3121: the confirm-timeout challenge asks for an estimate whose value is the model’s reaching timeout', () => {
  it('asks for 20 s, the timeout that reaches it, and names the confirmation’s time', () => {
    const estimate = challenge({}, 'rollback-reachable').estimate;
    expect(LONGEST_ROLLBACK_TIMEOUT_S).toBe(20);
    expect(estimate?.value).toBe(20);
    expect(estimate?.tolerance).toBe(10);
    expect(
      challenge({ trial: 'mtu', timeoutS: estimate!.value }, 'rollback-reachable').reached,
    ).toBe(true);
    expect(estimate?.gap.en).toContain('confirms at 30 s');
    expect(estimate?.gap.ja).toContain('30 秒後');
  });

  it('the other challenges ask for no estimate', () => {
    expect(challenge({}, 'consistent-none').estimate).toBeUndefined();
    expect(challenge({}, 'data-exists').estimate).toBeUndefined();
  });
});

describe('TC-3630: which confirmed commit is still in force an hour later', () => {
  it('the MTU change is confirmed at 30 s and stays; the eth0 change cannot be, and is undone', () => {
    expect(survivingTrials(600)).toEqual(['mtu']);
    expect(confirmedFor('shut-mgmt', 600).running.eth0!.enabled).toBe(true);
  });
  it('neither stays when the timeout ends before the confirmation', () => {
    expect(survivingTrials(20)).toEqual([]);
  });
});
