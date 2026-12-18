import type { WifiConfig, WirelessAssociationState, WirelessEvent } from '../../../types/wireless';

/**
 * One step of a station's way onto a BSS (IEEE 802.11): probe, open-system
 * authentication, association, then on an RSN network the 4-way handshake.
 * A phase is entered when its frame has arrived, never while it is awaited.
 */
export function transitionWirelessState(
  state: WirelessAssociationState,
  event: WirelessEvent,
  config: Pick<WifiConfig, 'ssid' | 'psk'>,
): WirelessAssociationState {
  if (event.type === 'deauth' || event.type === 'timeout') {
    return { phase: 'unassociated' };
  }

  switch (state.phase) {
    case 'unassociated':
      return event.type === 'beacon' && event.ssid === config.ssid ? { phase: 'probing' } : state;
    case 'probing':
      return event.type === 'probeResponse' && event.ssid === config.ssid
        ? { phase: 'authenticating' }
        : state;
    case 'authenticating':
      return event.type === 'authSuccess' ? { phase: 'authenticated' } : state;
    case 'authenticated':
      if (event.type === 'assocSuccess') {
        return config.psk
          ? { phase: 'associated', apId: event.apId }
          : { phase: 'connected', apId: event.apId };
      }
      return state;
    case 'associated':
      return event.type === 'eapolM1' ? { ...state, phase: '4way' } : state;
    case '4way':
      return event.type === 'eapolM4' ? { ...state, phase: 'connected' } : state;
    case 'connected':
      return state;
  }
}
