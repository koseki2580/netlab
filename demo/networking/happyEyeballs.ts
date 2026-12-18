/**
 * The Happy Eyeballs and NAT64 lesson (REQ-386).
 *
 * Happy Eyeballs v2 (RFC 8305): a dual-stack client tries IPv6 first and, if
 * it has not connected within the Connection Attempt Delay (250 ms
 * recommended), starts IPv4 too; the first to connect wins. Simplified: the
 * AAAA and A answers arrive together, and a connection takes one round trip.
 *
 * NAT64/DNS64 (RFC 6146, 6147): on an IPv6-only network, DNS64 makes up an
 * AAAA for an IPv4-only name by putting the IPv4 address in the well-known
 * prefix 64:ff9b::/96 (RFC 6052), and the NAT64 turns the packet into IPv4.
 */
export type Scenario = 'v6-ok' | 'v6-broken' | 'v6-slow';
export const SCENARIOS: readonly Scenario[] = ['v6-ok', 'v6-broken', 'v6-slow'];

/** RFC 8305 §5's recommended Connection Attempt Delay, ms. */
export const ATTEMPT_DELAY_MS = 250;
/** How long a client that tries one address at a time waits on a dead one: Windows' default TCP connect timeout (3 + 6 + 12 s). */
export const NAIVE_TIMEOUT_MS = 21_000;

/** Round trip to the server over each family, ms; null when packets vanish. */
export const RTT: Record<Scenario, { readonly v6: number | null; readonly v4: number }> = {
  'v6-ok': { v6: 20, v4: 30 },
  'v6-broken': { v6: null, v4: 30 },
  'v6-slow': { v6: 300, v4: 30 },
};

export interface Outcome {
  readonly family: 'IPv6' | 'IPv4';
  /** When the connection is up, ms after the first attempt. */
  readonly connectedMs: number;
}

/** Happy Eyeballs: IPv6 at 0, IPv4 after `delayMs` (250 ms) if IPv6 is not up yet; the first wins. */
export function happyEyeballs(scenario: Scenario, delayMs: number = ATTEMPT_DELAY_MS): Outcome {
  const { v6, v4 } = RTT[scenario];
  if (v6 !== null && v6 <= delayMs) return { family: 'IPv6', connectedMs: v6 };
  const viaV4 = delayMs + v4;
  if (v6 !== null && v6 <= viaV4) return { family: 'IPv6', connectedMs: v6 };
  return { family: 'IPv4', connectedMs: viaV4 };
}

/**
 * Connection attempts Happy Eyeballs opens: IPv4 is started only if IPv6 has
 * not connected within `delayMs`. With `delayMs` 0 (no Connection Attempt
 * Delay, both started together) every connection opens two: the simultaneous
 * start RFC 8305 §5 (and RFC 6555 §4 before it) avoids.
 */
export function connectionAttempts(scenario: Scenario, delayMs: number = ATTEMPT_DELAY_MS): number {
  const { v6 } = RTT[scenario];
  return v6 !== null && v6 <= delayMs ? 1 : 2;
}

/** A client that tries IPv6, waits for it to succeed or time out, then tries IPv4. */
export function oneAtATime(scenario: Scenario): Outcome {
  const { v6, v4 } = RTT[scenario];
  if (v6 !== null) return { family: 'IPv6', connectedMs: v6 };
  return { family: 'IPv4', connectedMs: NAIVE_TIMEOUT_MS + v4 };
}

/** DNS64: the IPv4 address in the last 32 bits of 64:ff9b::/96, written as two hex groups. */
export function synthesize(ipv4: string): string {
  const [a, b, c, d] = ipv4.split('.').map(Number) as [number, number, number, number];
  return `64:ff9b::${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
}

/** NAT64: the IPv4 address a synthesized one stands for. */
export function embeddedIpv4(ipv6: string): string {
  const [high = '0', low = '0'] = ipv6.replace('64:ff9b::', '').split(':');
  const h = parseInt(high, 16);
  const l = parseInt(low, 16);
  return [h >> 8, h & 0xff, l >> 8, l & 0xff].join('.');
}

export const CLIENT_V6 = '2001:db8:1::10';
export const NAT64_POOL_V4 = '203.0.113.1';

export interface Translation {
  readonly v6: { readonly src: string; readonly dst: string };
  readonly v4: { readonly src: string; readonly dst: string };
}

/** The client's packet before and after the NAT64. */
export function translate(siteV4: string): Translation {
  const dst = synthesize(siteV4);
  return {
    v6: { src: CLIENT_V6, dst },
    v4: { src: NAT64_POOL_V4, dst: embeddedIpv4(dst) },
  };
}

interface Choice {
  readonly id: string;
  readonly label: { readonly en: string; readonly ja: string };
}

/**
 * The NAT64 part's two questions for one site (REQ-718): the AAAA address
 * DNS64 makes up, beside two wrong forms (the decimal numbers written as hex
 * groups, and the right bits under the phone's own prefix), and the IPv4
 * source the site sees. The choices are rotated by site, so the right one is
 * not always in the same place.
 */
export function nat64Questions(siteV4: string): {
  aaaa: { options: readonly Choice[]; answer: string };
  source: { options: readonly Choice[]; answer: string };
} {
  const right = synthesize(siteV4);
  const bits = right.replace('64:ff9b::', '');
  const plain = (text: string) => ({ en: text, ja: text });
  const aaaa: Choice[] = [
    { id: 'embedded', label: plain(right) },
    { id: 'decimal', label: plain(`64:ff9b::${siteV4.split('.').join(':')}`) },
    { id: 'own-prefix', label: plain(`${CLIENT_V6.replace(/::.*$/, '')}::${bits}`) },
  ];
  const turn = Number(siteV4.split('.')[3]) % aaaa.length;
  const { v4 } = translate(siteV4);
  return {
    aaaa: { options: [...aaaa.slice(turn), ...aaaa.slice(0, turn)], answer: 'embedded' },
    source: {
      options: [
        {
          id: 'nat64',
          label: {
            en: `${v4.src}, an IPv4 address of the NAT64’s own`,
            ja: `${v4.src}（NAT64 自身の IPv4 アドレス）`,
          },
        },
        {
          id: 'phone',
          label: {
            en: `The phone’s address, ${CLIENT_V6}`,
            ja: `スマートフォンのアドレス ${CLIENT_V6}`,
          },
        },
      ],
      answer: 'nat64',
    },
  };
}
