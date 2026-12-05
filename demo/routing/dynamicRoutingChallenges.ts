/**
 * The Dynamic Routing lesson's BGP challenges (REQ-449, REQ-450): goals
 * reached with the LOCAL_PREF R1 gives routes learned from R3. Every `reached`
 * and every number in `why` comes from the simulator's BGP decision process
 * (src/routing/bgp/BgpProtocol.ts) run on the lesson's topology.
 *
 * RFC 4271 §9.1.1: the highest LOCAL_PREF is preferred first. §9.1.2.2: on a
 * tie, (a) the shortest AS_PATH, (b) the lowest ORIGIN, (c) the lowest MED
 * among routes from the same neighbouring AS, (d) eBGP over iBGP, (e) the
 * lowest IGP cost to the next hop (not modelled), (f) the lowest BGP Identifier.
 */
import type { Challenge } from '../components/LessonChallenges';
import { BgpProtocol } from '../../src/routing/bgp/BgpProtocol';
import type { NetworkTopology } from '../../src/types/topology';

/** The LOCAL_PREF input for the session to R3. */
export const LOCAL_PREF_RANGE = { min: 0, max: 400, step: 1 } as const;
/** What R1 sets on routes from R3 until the learner changes it. */
export const START_R3_LOCAL_PREF = 100;

/** The BGP topology for a LOCAL_PREF on R1's session to R3. */
export type TopologyFor = (r3LocalPref: number) => NetworkTopology;

const C2_NETWORK = '10.4.0.0/24';

interface R1View {
  /** R1's chosen next hop toward C2's network. */
  readonly nextHop: string;
  /** Its AS_PATH length. */
  readonly asPathLength: number;
}

function r1View(topology: NetworkTopology): R1View | null {
  const route = new BgpProtocol()
    .computeRoutes(topology)
    .find((entry) => entry.nodeId === 'r1' && entry.destination === C2_NETWORK);
  return route ? { nextHop: route.nextHop, asPathLength: route.metric } : null;
}

interface Session {
  readonly peer: string;
  readonly localPref: number;
  readonly remoteAs: number;
  readonly peerRouterId: string;
}

/** R1's two sessions, read from the topology's configuration. */
function sessions(topology: NetworkTopology): { viaR2: Session; viaR3: Session } {
  const r1 = topology.nodes.find((node) => node.id === 'r1')!.data.bgpConfig!;
  const session = (peer: string): Session => {
    const neighbor = r1.neighbors.find((n) => n.address === peer)!;
    const owner = topology.nodes.find((node) =>
      node.data.interfaces?.some((iface) => iface.ipAddress === peer),
    )!;
    return {
      peer,
      localPref: neighbor.localPref ?? 100,
      remoteAs: neighbor.remoteAs,
      peerRouterId: owner.data.bgpConfig!.routerId,
    };
  };
  const [first, second] = r1.neighbors;
  return { viaR2: session(first!.address), viaR3: session(second!.address) };
}

const cache = new WeakMap<TopologyFor, number>();

/** The smallest LOCAL_PREF on the R3 session that makes R1 send toward R3 (REQ-450). */
export function smallestLocalPrefViaR3(topologyFor: TopologyFor): number {
  const known = cache.get(topologyFor);
  if (known !== undefined) return known;
  const viaR3 = sessions(topologyFor(START_R3_LOCAL_PREF)).viaR3.peer;
  for (let lp = LOCAL_PREF_RANGE.min; lp <= LOCAL_PREF_RANGE.max; lp += LOCAL_PREF_RANGE.step) {
    if (r1View(topologyFor(lp))?.nextHop === viaR3) {
      cache.set(topologyFor, lp);
      return lp;
    }
  }
  throw new Error('no LOCAL_PREF in range sends R1 toward R3');
}

export function dynamicRoutingChallenges(
  r3LocalPref: number,
  topologyFor: TopologyFor,
): Challenge[] {
  const topology = topologyFor(r3LocalPref);
  const view = r1View(topology);
  const { viaR2, viaR3 } = sessions(topology);
  const smallest = smallestLocalPrefViaR3(topologyFor);
  // Each route's AS_PATH length, from the decision with that route winning.
  const r2Length = r1View(topologyFor(LOCAL_PREF_RANGE.min))!.asPathLength;
  const r3Length = r1View(topologyFor(LOCAL_PREF_RANGE.max))!.asPathLength;

  const viaR3Reached = view?.nextHop === viaR3.peer && r3LocalPref === smallest;
  const tieReached = r3LocalPref === viaR2.localPref && view?.nextHop === viaR2.peer;

  return [
    {
      id: 'via-r3',
      goal: {
        en: `Find the smallest LOCAL_PREF on R1’s session to R3 that makes R1 send traffic for ${C2_NETWORK} through R3.`,
        ja: `R1 が ${C2_NETWORK} 宛てを R3 経由で送るようになる、R3 とのセッションの LOCAL_PREF のいちばん小さい値を見つけてください。`,
      },
      hint: {
        en: 'LOCAL_PREF is compared first. Is an equal LOCAL_PREF enough, and if not, what decides then?',
        ja: 'LOCAL_PREF は最初に比べられます。同じ値で足りるでしょうか。足りないなら、そのときは何で決まるでしょう？',
      },
      reached: viaR3Reached,
      why: viaR3Reached
        ? {
            en: `LOCAL_PREF ${r3LocalPref} beats the ${viaR2.localPref} on the route via R2, and LOCAL_PREF is compared first: R1’s next hop is now ${view?.nextHop}. The AS_PATH lengths (${r2Length} and ${r3Length}) never count. At ${viaR2.localPref} the two tie, and the later steps pick R2 by its lower BGP Identifier, ${viaR2.peerRouterId} against ${viaR3.peerRouterId}.`,
            ja: `LOCAL_PREF ${r3LocalPref} は R2 経由の経路の ${viaR2.localPref} より大きく、LOCAL_PREF は最初に比べられるので、R1 の次ホップは ${view?.nextHop} になりました。AS_PATH の長さ（${r2Length} と ${r3Length}）は比べられません。${viaR2.localPref} だと 2 つは並び、そのあとの手順で BGP Identifier の小さい R2（${viaR2.peerRouterId}、R3 は ${viaR3.peerRouterId}）が選ばれます。`,
          }
        : {
            en: 'Not yet: R1 still sends through R2, or a smaller LOCAL_PREF would already do.',
            ja: 'まだです。R1 はまだ R2 経由で送っているか、もっと小さい LOCAL_PREF でも足ります。',
          },
      // Tolerance 0: 200 (equal) is exactly the estimate that misses the
      // tie-break, and the input moves in steps of 1.
      estimate: {
        unit: { en: '(LOCAL_PREF)', ja: '（LOCAL_PREF）' },
        value: smallest,
        tolerance: 0,
        question: {
          en: 'First, estimate: the smallest LOCAL_PREF on the R3 session that moves R1 to R3?',
          ja: 'まず予想：R1 を R3 経由に変える、R3 とのセッションの LOCAL_PREF のいちばん小さい値は？',
        },
        gapLow: {
          en: `An equal LOCAL_PREF only ties: with ${viaR2.localPref} on both, the AS_PATHs are both ${r2Length} long, MED is not compared across two different ASes, both are eBGP, and the lowest BGP Identifier, ${viaR2.peerRouterId}, keeps R2. It takes ${smallest}.`,
          ja: `同じ LOCAL_PREF では並ぶだけです。両方 ${viaR2.localPref} だと AS_PATH はどちらも長さ ${r2Length}、別の AS どうしなので MED は比べず、どちらも eBGP で、最後に BGP Identifier の小さい ${viaR2.peerRouterId} が R2 を選びます。${smallest} が必要です。`,
        },
        gapHigh: {
          en: `Any LOCAL_PREF above the other route’s ${viaR2.localPref} wins outright, by however little: ${smallest} is enough.`,
          ja: `相手の経路の ${viaR2.localPref} より大きければ、差がどれだけ小さくてもそこで決まります。${smallest} で足ります。`,
        },
        gap: {
          en: `LOCAL_PREF decides first, and only a higher value wins: an equal ${viaR2.localPref} ties, and the lowest BGP Identifier (${viaR2.peerRouterId}) keeps R2. The smallest is ${smallest}.`,
          ja: `LOCAL_PREF が最初に決め、勝つのは大きい値だけです。同じ ${viaR2.localPref} では並び、BGP Identifier の小さい ${viaR2.peerRouterId} が R2 を選びます。いちばん小さい値は ${smallest} です。`,
        },
      },
    },
    {
      id: 'tie',
      goal: {
        en: 'Give the route via R3 the same LOCAL_PREF as the route via R2, and find which later step still picks R2.',
        ja: 'R3 経由の経路に R2 経由と同じ LOCAL_PREF を付けて、それでも R2 を選ぶのはどの手順かを確かめてください。',
      },
      hint: {
        en: 'Walk down the list below LOCAL_PREF: which steps could tell AS65002 and AS65003 apart?',
        ja: 'LOCAL_PREF の次からリストを順にたどってみましょう。AS65002 と AS65003 を区別できる手順はどれでしょう？',
      },
      reached: tieReached,
      why: tieReached
        ? {
            en: `Both routes have LOCAL_PREF ${r3LocalPref}. Their AS_PATHs are both ${view?.asPathLength} long, ORIGIN is the same, MED is compared only between routes from the same neighbouring AS (AS${viaR2.remoteAs} and AS${viaR3.remoteAs} differ), and both are eBGP. The lowest BGP Identifier decides: ${viaR2.peerRouterId} (R2) against ${viaR3.peerRouterId} (R3), so the next hop stays ${view?.nextHop}. A real router compares the IGP cost to the next hop just before this; the simulator does not.`,
            ja: `どちらの経路も LOCAL_PREF は ${r3LocalPref} です。AS_PATH はどちらも長さ ${view?.asPathLength}、ORIGIN も同じで、MED は同じ隣の AS から来た経路どうしでしか比べません（AS${viaR2.remoteAs} と AS${viaR3.remoteAs} は別）。どちらも eBGP です。最後に BGP Identifier の小さいほうが選ばれます。R2 は ${viaR2.peerRouterId}、R3 は ${viaR3.peerRouterId} なので、次ホップは ${view?.nextHop} のままです。実際のルータはこの直前に次ホップまでの IGP コストも比べますが、このシミュレータでは比べません。`,
          }
        : {
            en: 'Not yet: the two routes do not have the same LOCAL_PREF.',
            ja: 'まだです。2 つの経路の LOCAL_PREF が同じになっていません。',
          },
    },
  ];
}
