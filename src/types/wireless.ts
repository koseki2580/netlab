export type WifiRole = 'access-point' | 'station';

export interface WifiConfig {
  readonly role: WifiRole;
  readonly ssid: string;
  readonly psk?: string;
  readonly apId?: string;
}

export interface WirelessLinkConfig {
  readonly ssid: string;
  readonly channel: number;
  readonly bandMhz: number;
  readonly txPowerDbm: number;
  readonly antennaGainDbi?: number;
  readonly lossSeed?: number;
}

/**
 * Where a station is on its way onto a BSS (IEEE 802.11): each phase names what
 * has really happened. `probing`: it heard a beacon and probes. `authenticating`:
 * the AP answered the probe and open-system authentication is asked.
 * `authenticated`: the Authentication response came (802.11 state 2).
 * `associated`: the Association response came (state 3); on an RSN network the
 * data port stays closed until the 4-way handshake. `4way`: message 1 arrived
 * and the keys are being agreed. `connected`: open network associated, or
 * message 4 done and the keys installed.
 */
export type WirelessAssociationPhase =
  | 'unassociated'
  | 'probing'
  | 'authenticating'
  | 'authenticated'
  | 'associated'
  | '4way'
  | 'connected';

export interface WirelessAssociationState {
  readonly phase: WirelessAssociationPhase;
  readonly apId?: string;
}

export type WirelessEvent =
  | { readonly type: 'beacon'; readonly ssid: string }
  | { readonly type: 'probeResponse'; readonly ssid: string }
  | { readonly type: 'authSuccess' }
  | { readonly type: 'assocSuccess'; readonly apId: string }
  | { readonly type: 'eapolM1' }
  | { readonly type: 'eapolM2' }
  | { readonly type: 'eapolM3' }
  | { readonly type: 'eapolM4' }
  | { readonly type: 'deauth' }
  | { readonly type: 'timeout' };
