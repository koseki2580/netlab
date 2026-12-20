import { createContext } from 'react';
import type { InFlightPacket } from '../types/packets';
import type { DhcpLeaseState, DnsCache } from '../types/services';
import type { SimulationState } from '../types/simulation';
import type { SimulationEngine } from './SimulationEngine';

/*
 * The context alone, apart from its provider, so that a canvas part can read
 * the simulation without pulling the engine into the canvas's first load.
 */

export interface SimulationContextValue {
  engine: SimulationEngine;
  state: SimulationState;
  sendPacket: (packet: InFlightPacket) => Promise<void>;
  simulateDhcp: (clientNodeId: string) => Promise<boolean>;
  simulateDns: (clientNodeId: string, hostname: string) => Promise<string | null>;
  getDhcpLeaseState: (nodeId: string) => DhcpLeaseState | null;
  getDnsCache: (nodeId: string) => DnsCache | null;
  exportPcap: (traceId?: string) => Uint8Array;
  animationSpeed: number;
  setAnimationSpeed: (ms: number) => void;
  isRecomputing: boolean;
}

export const SimulationContext = createContext<SimulationContextValue | null>(null);
