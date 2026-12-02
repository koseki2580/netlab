/** REQ-449 — The DHCP relay lesson's challenges, checked by its model (TC-2970). */
import { describe, expect, it } from 'vitest';
import { dhcpRelayChallenges, type DhcpRelayChallengeState } from './dhcpRelayChallenges';

/** The lesson's controls when the trace first appears. */
const INITIAL: DhcpRelayChallengeState = { shown: 'working', port: 'Gi1/0/5' };

const challenge = (state: Partial<DhcpRelayChallengeState>, id: string) =>
  dhcpRelayChallenges({ ...INITIAL, ...state }).find((c) => c.id === id)!;

describe('TC-2970: the DHCP relay challenges are reached only by settings the relay model says reach them', () => {
  it('none is reached in the lesson’s initial state', () => {
    expect(dhcpRelayChallenges(INITIAL).map((c) => [c.id, c.reached])).toEqual([
      ['silent-server', false],
      ['helper-elsewhere', false],
      ['reserved-by-port', false],
    ]);
  });

  it('the VLAN 30 client is relayed with giaddr 10.0.30.1 and gets no OFFER; with no relay the DISCOVER never reaches the server', () => {
    const reached = challenge({ shown: 'no-pool' }, 'silent-server');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('giaddr 10.0.30.1');
    expect(reached.why.en).toContain('10.0.30.0/24');
    expect(reached.why.ja).toContain('giaddr 10.0.30.1');
    expect(challenge({ shown: 'no-relay' }, 'silent-server').reached).toBe(false);
    expect(challenge({ shown: 'vlan10-only' }, 'silent-server').reached).toBe(false);
  });

  it('a relay on Vlan10 only leaves the VLAN 20 broadcast at R1; no relay at all does not count', () => {
    const reached = challenge({ shown: 'vlan10-only' }, 'helper-elsewhere');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('R1 relays only on Vlan10');
    expect(reached.why.en).toContain('arrives on Vlan20');
    expect(reached.why.ja).toContain('Vlan20');
    expect(challenge({ shown: 'no-relay' }, 'helper-elsewhere').reached).toBe(false);
  });

  it('port Gi1/0/7 gets its reserved 10.0.20.50; Gi1/0/5 gets the pool’s first address', () => {
    const reached = challenge({ port: 'Gi1/0/7' }, 'reserved-by-port');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('circuit ID Gi1/0/7');
    expect(reached.why.en).toContain('offers 10.0.20.50');
    expect(reached.why.ja).toContain('10.0.20.50');
    expect(challenge({ port: 'Gi1/0/5' }, 'reserved-by-port').reached).toBe(false);
  });
});
