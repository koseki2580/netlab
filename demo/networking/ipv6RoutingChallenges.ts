/**
 * The IPv6 routing lesson's network (OSPFv3 + MP-BGP, three routers) and its
 * challenges (REQ-449): goals reached with the lesson's link-failure toggles,
 * each checked against the routes the protocols compute.
 */
import type { Challenge } from '../components/LessonChallenges';
import { BgpProtocol } from '../../src/routing/bgp/BgpProtocol';
import { OspfV3Protocol } from '../../src/routing/ospf/OspfV3Protocol';
import type { RouteEntry } from '../../src/types/routing';
import type { NetworkTopology } from '../../src/types/topology';

function iface(id: string, ip: string, ipv6: string, mac: string) {
  return {
    id,
    name: id,
    ipAddress: ip,
    prefixLength: 30,
    ipv6Address: ipv6,
    prefixLength6: 64,
    macAddress: mac,
  };
}

function baseTopology(linkFailed: boolean, r1r3Failed: boolean): NetworkTopology {
  return {
    nodes: [
      {
        id: 'r1',
        type: 'router',
        position: { x: 120, y: 160 },
        data: {
          label: 'R1',
          role: 'router',
          layerId: 'l3',
          interfaces: [
            iface('r1-a', '10.0.0.1', '2001:db8:12::1', '02:00:00:00:01:01'),
            iface('r1-b', '10.0.1.1', '2001:db8:13::1', '02:00:00:00:01:02'),
          ],
          ospfv3Config: {
            routerId: '1.1.1.1',
            areas: [{ areaId: '0.0.0.0', networks: ['2001:db8:12::/64', '2001:db8:13::/64'] }],
          },
          bgpConfig: {
            localAs: 65001,
            routerId: '1.1.1.1',
            networks: ['2001:db8:1::/64'],
            neighbors: [{ address: '2001:db8:12::2', remoteAs: 65002, families: ['v6'] }],
          },
        },
      },
      {
        id: 'r2',
        type: 'router',
        position: { x: 420, y: 90 },
        data: {
          label: 'R2',
          role: 'router',
          layerId: 'l3',
          interfaces: [
            iface('r2-a', '10.0.0.2', '2001:db8:12::2', '02:00:00:00:02:01'),
            iface('r2-c', '10.0.2.1', '2001:db8:23::1', '02:00:00:00:02:02'),
          ],
          ospfv3Config: {
            routerId: '2.2.2.2',
            areas: [{ areaId: '0.0.0.0', networks: ['2001:db8:12::/64', '2001:db8:23::/64'] }],
          },
          bgpConfig: {
            localAs: 65002,
            routerId: '2.2.2.2',
            networks: ['2001:db8:2::/64'],
            neighbors: [{ address: '2001:db8:12::1', remoteAs: 65001, families: ['v6'] }],
          },
        },
      },
      {
        id: 'r3',
        type: 'router',
        position: { x: 420, y: 260 },
        data: {
          label: 'R3',
          role: 'router',
          layerId: 'l3',
          interfaces: [
            iface('r3-b', '10.0.1.2', '2001:db8:13::2', '02:00:00:00:03:01'),
            iface('r3-c', '10.0.2.2', '2001:db8:23::2', '02:00:00:00:03:02'),
          ],
          ospfv3Config: {
            routerId: '3.3.3.3',
            areas: [{ areaId: '0.0.0.0', networks: ['2001:db8:13::/64', '2001:db8:23::/64'] }],
          },
        },
      },
    ],
    edges: [
      { id: 'e12', source: 'r1', target: 'r2', data: { state: linkFailed ? 'down' : 'up' } },
      { id: 'e13', source: 'r1', target: 'r3', data: { state: r1r3Failed ? 'down' : 'up' } },
      { id: 'e23', source: 'r2', target: 'r3' },
    ],
    areas: [],
    routeTables: new Map(),
  };
}

function withRoutes(topology: NetworkTopology): NetworkTopology {
  // The protocols see the failed link too: they route around it and drop the
  // sessions and prefixes that sat on it.
  const routes = [
    ...new OspfV3Protocol().computeRoutes(topology),
    ...new BgpProtocol().computeRoutes(topology),
  ];
  const routeTables = new Map<string, RouteEntry[]>();
  for (const route of routes) {
    routeTables.set(route.nodeId, [...(routeTables.get(route.nodeId) ?? []), route]);
  }
  return { ...topology, routeTables };
}

/** The lesson's network with its routes, before or after the R1–R2 (and R1–R3) link fails. */
export function ipv6RoutingTopology(linkFailed: boolean, r1r3Failed = false): NetworkTopology {
  return withRoutes(baseTopology(linkFailed, r1r3Failed));
}

/** The lesson's controls: which links are failed. */
export interface Ipv6RoutingChallengeState {
  readonly r1r2Failed: boolean;
  readonly r1r3Failed: boolean;
}

/** R2's MP-BGP prefix and the OSPFv3 prefix behind both R2 and R3. */
const BGP_PREFIX = '2001:db8:2::/64';
const OSPF_PREFIX = '2001:db8:23::/64';

interface R1View {
  readonly bgp: RouteEntry | undefined;
  readonly ospf: RouteEntry | undefined;
  /** R1's next hops towards OSPF_PREFIX (none when it has no route). */
  readonly ospfNextHops: readonly string[];
}

/** What R1 has for the two prefixes the lesson watches. */
function r1View(state: Ipv6RoutingChallengeState): R1View {
  const routes =
    ipv6RoutingTopology(state.r1r2Failed, state.r1r3Failed).routeTables.get('r1') ?? [];
  const bgp = routes.find(
    (route) => route.protocol === 'bgp' && route.af === 'v6' && route.destination === BGP_PREFIX,
  );
  const ospf = routes.find(
    (route) => route.protocol === 'ospfv3' && route.destination === OSPF_PREFIX,
  );
  const ospfNextHops = ospf
    ? (ospf.equalCostNextHops?.map((hop) => hop.nextHop) ?? [ospf.nextHop])
    : [];
  return { bgp, ospf, ospfNextHops };
}

const REACHING = {
  single: { r1r2Failed: false, r1r3Failed: true },
  bgpGone: { r1r2Failed: true, r1r3Failed: false },
} as const satisfies Record<string, Ipv6RoutingChallengeState>;

/** One OSPFv3 next hop left, and the MP-BGP route kept. */
function singlePathKeepsBgp(state: Ipv6RoutingChallengeState): boolean {
  const view = r1View(state);
  return view.bgp !== undefined && view.ospfNextHops.length === 1;
}

/** The MP-BGP route gone, while OSPFv3 still reaches its prefix. */
function bgpGoneOspfStays(state: Ipv6RoutingChallengeState): boolean {
  const view = r1View(state);
  return view.bgp === undefined && view.ospfNextHops.length > 0;
}

export function ipv6RoutingChallenges(state: Ipv6RoutingChallengeState): Challenge[] {
  const healthy = r1View({ r1r2Failed: false, r1r3Failed: false });
  const single = r1View(singlePathKeepsBgp(state) ? state : REACHING.single);
  const gone = r1View(bgpGoneOspfStays(state) ? state : REACHING.bgpGone);
  return [
    {
      id: 'single-path-keeps-bgp',
      goal: {
        en: `Leave R1 only one next hop towards ${OSPF_PREFIX}, while it keeps its MP-BGP route to ${BGP_PREFIX}.`,
        ja: `R1 の ${OSPF_PREFIX} への次ホップを 1 つだけにしつつ、${BGP_PREFIX} への MP-BGP の経路は残してください。`,
      },
      hint: {
        en: 'Which link does the BGP session itself run over, and which links carry the two equal-cost paths?',
        ja: 'BGP のセッション自体はどのリンクの上で張られていて、等コストの 2 つの経路はどのリンクを通るでしょうか？',
      },
      reached: singlePathKeepsBgp(state),
      // RFC 5340 (OSPFv3 SPF, equal-cost paths); RFC 4271 + RFC 4760 (MP-BGP over a directly connected session).
      why: {
        en: `With R1–R3 down, OSPFv3 recomputes and only ${single.ospfNextHops.join(', ')} is left of the ${healthy.ospfNextHops.length} equal-cost next hops (${healthy.ospfNextHops.join(', ')}). The BGP session runs between the R1–R2 link addresses, so ${BGP_PREFIX} stays, via ${single.bgp?.nextHop}. Losing a path is not losing a session: BGP cares only whether its neighbour’s address is still reachable.`,
        ja: `R1–R3 が落ちると OSPFv3 が計算し直し、等コストの次ホップ ${healthy.ospfNextHops.length} 個（${healthy.ospfNextHops.join('、')}）のうち ${single.ospfNextHops.join('、')} だけが残ります。BGP のセッションは R1–R2 のリンクのアドレス同士で張られているので、${BGP_PREFIX} は ${single.bgp?.nextHop} 経由で残ります。経路が 1 本減ってもセッションは切れません。BGP が気にするのは、ネイバーのアドレスにまだ届くかどうかだけです。`,
      },
    },
    {
      id: 'bgp-gone-ospf-stays',
      goal: {
        en: `Make R1 lose its MP-BGP route to ${BGP_PREFIX}, while OSPFv3 still gets it to ${OSPF_PREFIX}.`,
        ja: `R1 から ${BGP_PREFIX} への MP-BGP の経路を消しつつ、OSPFv3 では ${OSPF_PREFIX} にまだ届くようにしてください。`,
      },
      hint: {
        en: 'OSPFv3 routes around a failure. Does an eBGP session between link addresses do the same?',
        ja: 'OSPFv3 は障害を迂回します。リンクのアドレス同士で張った eBGP のセッションも同じでしょうか？',
      },
      reached: bgpGoneOspfStays(state),
      why: {
        en: `The eBGP session used the R1–R2 link addresses (next hop ${healthy.bgp?.nextHop}). With that link down, the address is unreachable, the session drops and ${BGP_PREFIX} is withdrawn. OSPFv3 simply routes around it: ${OSPF_PREFIX} is now via ${gone.ospfNextHops.join(', ')}.`,
        ja: `eBGP のセッションは R1–R2 のリンクのアドレス（次ホップ ${healthy.bgp?.nextHop}）で張られていました。そのリンクが落ちるとアドレスに届かなくなり、セッションが切れて ${BGP_PREFIX} は取り消されます。OSPFv3 は単に迂回し、${OSPF_PREFIX} は ${gone.ospfNextHops.join('、')} 経由になります。`,
      },
    },
  ];
}
