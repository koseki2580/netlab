import { describe, expect, it } from 'vitest';
import { transitionWirelessState } from './WirelessStateMachine';

describe('WirelessStateMachine', () => {
  it('walks a station through discovery, association, WPA2, and connection', () => {
    const config = { ssid: 'netlab-wifi', psk: 'correct horse battery staple' };
    let state = transitionWirelessState(
      { phase: 'unassociated' },
      { type: 'beacon', ssid: 'netlab-wifi' },
      config,
    );
    state = transitionWirelessState(state, { type: 'probeResponse', ssid: 'netlab-wifi' }, config);
    state = transitionWirelessState(state, { type: 'authSuccess' }, config);
    state = transitionWirelessState(state, { type: 'assocSuccess', apId: 'ap-1' }, config);
    state = transitionWirelessState(state, { type: 'eapolM1' }, config);
    state = transitionWirelessState(state, { type: 'eapolM2' }, config);
    state = transitionWirelessState(state, { type: 'eapolM3' }, config);
    state = transitionWirelessState(state, { type: 'eapolM4' }, config);

    expect(state).toEqual({ phase: 'connected', apId: 'ap-1' });
  });

  it('returns to unassociated on deauthentication', () => {
    expect(
      transitionWirelessState(
        { phase: 'connected', apId: 'ap-1' },
        { type: 'deauth' },
        { ssid: 'netlab-wifi' },
      ),
    ).toEqual({ phase: 'unassociated' });
  });
});

/**
 * IEEE 802.11: open-system authentication, then association, then (RSN) the
 * 4-way handshake installs the keys. Each phase is named for what has really
 * happened, not for the next frame awaited.
 */
describe('WirelessStateMachine phases follow 802.11 (REQ-775)', () => {
  const rsn = { ssid: 'netlab-wifi', psk: 'correct horse battery staple' };
  const open = { ssid: 'netlab-wifi' };
  const walk = (
    config: { ssid: string; psk?: string },
    events: Parameters<typeof transitionWirelessState>[1][],
  ) =>
    events
      .reduce<{ phase: string }[]>(
        (phases, event) => {
          const previous = phases[phases.length - 1] as Parameters<
            typeof transitionWirelessState
          >[0];
          return [...phases, transitionWirelessState(previous, event, config)];
        },
        [{ phase: 'unassociated' }],
      )
      .map((state) => state.phase);

  it('TC-3822: a WPA2 station is authenticated only after the Authentication response, associated only after the Association response, connected only after message 4', () => {
    expect(
      walk(rsn, [
        { type: 'beacon', ssid: 'netlab-wifi' },
        { type: 'probeResponse', ssid: 'netlab-wifi' },
        { type: 'authSuccess' },
        { type: 'assocSuccess', apId: 'ap-1' },
        { type: 'eapolM1' },
        { type: 'eapolM2' },
        { type: 'eapolM3' },
        { type: 'eapolM4' },
      ]),
    ).toEqual([
      'unassociated',
      'probing',
      'authenticating',
      'authenticated',
      'associated',
      '4way',
      '4way',
      '4way',
      'connected',
    ]);
  });

  it('TC-3823: an associated WPA2 station does not connect on message 4 without the handshake, and an open network connects at association', () => {
    expect(
      transitionWirelessState({ phase: 'associated', apId: 'ap-1' }, { type: 'eapolM4' }, rsn),
    ).toEqual({ phase: 'associated', apId: 'ap-1' });
    expect(
      transitionWirelessState(
        { phase: 'authenticating' },
        { type: 'assocSuccess', apId: 'ap-1' },
        rsn,
      ),
    ).toEqual({ phase: 'authenticating' });
    expect(
      walk(open, [
        { type: 'beacon', ssid: 'netlab-wifi' },
        { type: 'probeResponse', ssid: 'netlab-wifi' },
        { type: 'authSuccess' },
        { type: 'assocSuccess', apId: 'ap-1' },
      ]),
    ).toEqual(['unassociated', 'probing', 'authenticating', 'authenticated', 'connected']);
  });
});
