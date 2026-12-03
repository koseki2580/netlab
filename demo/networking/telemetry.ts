/**
 * The streaming-telemetry lesson (REQ-382): ten minutes of one 1 Gbit/s
 * interface — a steady 15 %, a 20-second burst to 100 %, and a 30-second
 * outage — watched by an SNMP poll every five minutes and by a gNMI
 * subscription sampling every ten seconds (SAMPLE) and pushing state changes
 * as they happen (ON_CHANGE). Both read utilisation the way monitors do: the
 * difference between two readings of the interface's octet counter.
 */
export const SECONDS = 600;
export const CAPACITY_BYTES_PER_S = 125_000_000; // 1 Gbit/s
export const BURST = { from: 130, to: 150 } as const;
export const OUTAGE = { from: 400, to: 430 } as const;
export const POLL_S = 300;
export const SAMPLE_S = 10;
export const COUNTER_PATH = '/interfaces/interface[name=eth1]/state/counters/in-octets';
export const STATUS_PATH = '/interfaces/interface[name=eth1]/state/oper-status';

const BASE = 0.15;

/** The link's real load in second t, 0–1. */
export function loadAt(t: number): number {
  if (t >= OUTAGE.from && t < OUTAGE.to) return 0;
  if (t >= BURST.from && t < BURST.to) return 1;
  return BASE;
}

export function operStatusAt(t: number): 'UP' | 'DOWN' {
  return t >= OUTAGE.from && t < OUTAGE.to ? 'DOWN' : 'UP';
}

/** The in-octets counter at the start of second t. */
export function inOctets(t: number): number {
  let total = 0;
  for (let second = 0; second < t; second++) total += loadAt(second) * CAPACITY_BYTES_PER_S;
  return total;
}

export interface Reading {
  /** End of the interval, s. */
  readonly at: number;
  /** Utilisation over the interval, %, from the counter difference. */
  readonly utilPct: number;
}

/**
 * Readings every `interval` seconds, each from two counter readings. With
 * `counterBits` 32 (REQ-451: the rule that a 1 Gbit/s interface's octet
 * counter is 64 bits, RFC 2863 §3.1.6, broken) the counter wraps at 2^32 and
 * the monitor allows for one wrap between two readings, as pollers do.
 */
export function readings(interval: number, counterBits: 32 | 64 = 64): Reading[] {
  const out: Reading[] = [];
  const wrap = 2 ** 32;
  const counter = (t: number) => (counterBits === 32 ? inOctets(t) % wrap : inOctets(t));
  for (let at = interval; at <= SECONDS; at += interval) {
    const diff = counter(at) - counter(at - interval);
    const bytes = counterBits === 32 && diff < 0 ? diff + wrap : diff;
    out.push({ at, utilPct: Math.round((bytes / (CAPACITY_BYTES_PER_S * interval)) * 1000) / 10 });
  }
  return out;
}

export const peak = (series: readonly Reading[]) => Math.max(...series.map((r) => r.utilPct));

/** What the poller sees of the link's state: its status at each poll. */
export function polledStatus(): { at: number; status: 'UP' | 'DOWN' }[] {
  const out: { at: number; status: 'UP' | 'DOWN' }[] = [];
  for (let at = POLL_S; at <= SECONDS; at += POLL_S) out.push({ at, status: operStatusAt(at) });
  return out;
}

/** ON_CHANGE: one notification each time the status changes. */
export function statusChanges(): { at: number; status: 'UP' | 'DOWN' }[] {
  const out: { at: number; status: 'UP' | 'DOWN' }[] = [];
  for (let t = 1; t < SECONDS; t++) {
    if (operStatusAt(t) !== operStatusAt(t - 1)) out.push({ at: t, status: operStatusAt(t) });
  }
  return out;
}
