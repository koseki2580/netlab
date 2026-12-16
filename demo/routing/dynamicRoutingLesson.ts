/**
 * The Dynamic Routing lesson's questions (REQ-630..634). Each names a
 * situation, asks where R1 hands the packet, and explains the answer with the
 * numbers the simulator's own routing code and the lesson's configuration give.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { protocolRegistry } from '../../src/registry/ProtocolRegistry';
import { bgpProtocol } from '../../src/routing/bgp/BgpProtocol';
import { ospfInterfaceCost } from '../../src/routing/ospf/OspfProtocol';
import type { RouteEntry } from '../../src/types/routing';
import type { NetworkTopology } from '../../src/types/topology';
import {
  C2_NETWORK,
  buildDynamicRoutingTopology,
  type DynamicProtocol,
  type LessonSetup,
} from './dynamicRoutingNetwork';
import { R1_COSTS_TOWARD_R2 } from './ospfConvergenceChallenges';
import { routeNextHops } from './routeDisplay';

export { R1_COSTS_TOWARD_R2 };

/** The packet whose sending time the RIP question compares: a full Ethernet MTU. */
const PACKET_BYTES = 1500;

/** The routers R1 may hand the packet to, joined with "+"; `none` when it has no route. */
export type Handover = 'r2' | 'r3' | 'r4' | 'r2+r3' | 'none';

export type QuestionId =
  | 'rip-speed'
  | 'rip-failure'
  | 'ospf-cost'
  | 'ospf-failure'
  | 'bgp-policy'
  | 'bgp-igp'
  | 'bgp-failure';

export interface LessonQuestion {
  readonly id: QuestionId;
  readonly protocol: DynamicProtocol;
  /** The learner picks R1's OSPF cost toward R2 as part of the question. */
  readonly setsCost: boolean;
  readonly startCost: number;
  readonly scene: Bilingual;
  readonly ask: Bilingual;
  readonly options: readonly { readonly id: Handover; readonly label: Bilingual }[];
  readonly action: Bilingual;
  /** The network while the question is open, and once the action has been taken. */
  readonly before: (cost: number) => LessonSetup;
  readonly after: (cost: number) => LessonSetup;
  readonly why: (cost: number) => Bilingual;
  /** After a failure: what the protocol sends to get there. */
  readonly how?: Bilingual;
}

/** A router's best route to C2's network, as the simulator computes it. */
export function routeToC2(topology: NetworkTopology, routerId = 'r1'): RouteEntry | undefined {
  return protocolRegistry
    .resolveRouteTable(topology)
    .get(routerId)
    ?.find((route) => route.destination === C2_NETWORK);
}

/** The router that has an address. */
export function ownerOf(topology: NetworkTopology, address: string): string | undefined {
  return topology.nodes.find((node) =>
    node.data.interfaces?.some((iface) => iface.ipAddress === address),
  )?.id;
}

/** The routers R1's route to C2 names, lowest first. */
export function r1HandsTo(topology: NetworkTopology): string[] {
  const route = routeToC2(topology);
  return route
    ? routeNextHops(route)
        .map((hop) => ownerOf(topology, hop))
        .filter((id): id is string => id !== undefined)
        .sort()
    : [];
}

/** A link's speed in words: `1 Gbit/s`, `1 Mbit/s`. */
export function speedText(bps: number): string {
  return bps >= 1e9 ? `${bps / 1e9} Gbit/s` : `${bps / 1e6} Mbit/s`;
}

function speedOf(topology: NetworkTopology, edgeId: string): number {
  return topology.edges.find((edge) => edge.id === edgeId)?.data?.link?.bandwidthBps ?? Infinity;
}

/** How long one full packet takes to be put on these links, one after another, in ms. */
function sendingMs(topology: NetworkTopology, edgeIds: readonly string[]): number {
  const ms = edgeIds.reduce(
    (sum, id) => sum + (PACKET_BYTES * 8 * 1000) / speedOf(topology, id),
    0,
  );
  return Number(ms.toPrecision(3));
}

/** The OSPF cost a router charges on its side toward another, or onto C2's network. */
function costToward(topology: NetworkTopology, from: string, to: string): number {
  const node = topology.nodes.find((candidate) => candidate.id === from)!;
  const iface = node.data.interfaces!.find(
    (candidate) => candidate.id === (to === 'c2' ? 'lan4' : `to-${to}`),
  )!;
  return ospfInterfaceCost(node, iface);
}

/** The costs along one way from R1 to C2's network, added up: `1 + 1 + 1 = 3`. */
function costSum(topology: NetworkTopology, via: 'r2' | 'r3'): string {
  const costs = [
    costToward(topology, 'r1', via),
    costToward(topology, via, 'r4'),
    costToward(topology, 'r4', 'c2'),
  ];
  return `${costs.join(' + ')} = ${costs.reduce((sum, cost) => sum + cost, 0)}`;
}

const VIA_R2: Bilingual = { en: 'R2', ja: 'R2' };
const VIA_R3: Bilingual = { en: 'R3', ja: 'R3' };
const VIA_BOTH: Bilingual = { en: 'R2 and R3, sharing', ja: 'R2 と R3 の両方（分け合う）' };
const ASK: Bilingual = {
  en: 'Who does R1 hand the packet for C2 to?',
  ja: 'R1 は C2 宛てのパケットをだれに渡す？',
};
const ASK_AFTER: Bilingual = {
  en: 'Who does R1 hand the next packet to?',
  ja: '次のパケットを、R1 はだれに渡す？',
};
const SEND: Bilingual = { en: 'Send a packet from C1 to C2', ja: 'C1 から C2 へパケットを送る' };
const FAIL = (link: string): Bilingual => ({
  en: `Fail ${link}, then send`,
  ja: `${link} を落として送る`,
});

const DIRECT: LessonSetup = { protocol: 'rip', directLink: true };

const QUESTIONS: readonly LessonQuestion[] = [
  {
    id: 'rip-speed',
    protocol: 'rip',
    setsCost: false,
    startCost: 1,
    scene: {
      en: 'R1 can reach C2 in two ways: straight to R4 over a slow 1 Mbit/s link, or through R2 (or R3) over links 1000 times faster. Every router here runs RIP.',
      ja: 'R1 から C2 へは 2 通りあります。R4 へ直接つながる遅い 1 Mbit/s のリンクか、R2（または R3）を通る 1000 倍速いリンクです。どのルータも RIP を動かしています。',
    },
    ask: ASK,
    options: [
      {
        id: 'r4',
        label: { en: 'R4, over the slow link', ja: 'R4（遅いリンクで直接）' },
      },
      { id: 'r2', label: { en: 'R2, over the fast links', ja: 'R2（速いリンク）' } },
      { id: 'r2+r3', label: VIA_BOTH },
    ],
    action: SEND,
    before: () => DIRECT,
    after: () => DIRECT,
    why: () => {
      const topology = buildDynamicRoutingTopology(DIRECT);
      const direct = routeToC2(topology)!.metric;
      const around = routeToC2(
        buildDynamicRoutingTopology({ ...DIRECT, down: ['e-r1-r4'] }),
      )!.metric;
      const slowMs = sendingMs(topology, ['e-r1-r4']);
      const fastMs = sendingMs(topology, ['e-r1-r2', 'e-r2-r4']);
      const slow = speedText(speedOf(topology, 'e-r1-r4'));
      return {
        en: `RIP counts hops, the routers still to cross, and nothing else. Straight to R4 is ${direct} hop; through R2 or R3 is ${around} hops. So R1 takes the ${slow} link, although putting one ${PACKET_BYTES}-byte packet on it takes ${slowMs} ms, against ${fastMs} ms for the two fast links together. A RIP message has no field for speed.`,
        ja: `RIP が数えるのはホップ数、つまりこの先に通るルータの数だけです。R4 へ直接なら ${direct} ホップ、R2 か R3 を通ると ${around} ホップ。だから R1 は ${slow} のリンクを選びます。${PACKET_BYTES} バイトのパケット 1 個を送り出すのに ${slowMs} ms かかり、速いリンク 2 本なら合わせて ${fastMs} ms なのに、です。RIP のメッセージには、速さを書く欄がありません。`,
      };
    },
  },
  {
    id: 'rip-failure',
    protocol: 'rip',
    setsCost: false,
    startCost: 1,
    scene: {
      en: 'R1 is using the direct link to R4. Now that link breaks. Nobody types in a new route.',
      ja: 'R1 は R4 への直接のリンクを使っています。そのリンクが切れます。新しい経路をだれかが入力することはありません。',
    },
    ask: ASK_AFTER,
    options: [
      { id: 'r2', label: { en: 'Only R2', ja: 'R2 だけ' } },
      { id: 'r2+r3', label: VIA_BOTH },
      {
        id: 'none',
        label: { en: 'Nobody: C2 is out of reach', ja: 'だれにも渡せない（届かない）' },
      },
    ],
    action: FAIL('R1–R4'),
    before: () => DIRECT,
    after: () => ({ ...DIRECT, down: ['e-r1-r4'] }),
    why: () => {
      const hops = routeToC2(buildDynamicRoutingTopology({ ...DIRECT, down: ['e-r1-r4'] }))!.metric;
      return {
        en: `Through R2 and through R3 are ${hops} hops each, so RIP cannot tell them apart. R1 keeps both, and each flow of packets goes by one of them.`,
        ja: `R2 経由も R3 経由も ${hops} ホップなので、RIP には区別がつきません。R1 は両方を経路表に入れ、通信（フロー）ごとにどちらか 1 つを使います。`,
      };
    },
    how: {
      en: 'How RIP gets there: R1 drops the route at once, because its own link went down, and learns the other ways from R2’s and R3’s next updates. RIP routers send their whole table every 30 seconds. If a neighbour only falls silent, its routes are kept for 180 seconds first.',
      ja: 'RIP はどうやって切り替える？：自分のリンクが切れたので、R1 はその経路をすぐ捨てます。ほかの道は、R2 と R3 が次に送る更新で知ります。RIP のルータは 30 秒ごとに経路表を丸ごと送ります。隣のルータがただ黙っただけのときは、180 秒待ってからその経路を捨てます。',
    },
  },
  {
    id: 'ospf-cost',
    protocol: 'ospf',
    setsCost: true,
    startCost: 1,
    scene: {
      en: 'Every OSPF router knows every link and its cost. A way’s total is the cost of each link the packet leaves by; the costs are written under the routers. Choose R1’s cost toward R2, then add up both ways.',
      ja: 'OSPF のルータは、すべてのリンクとそのコストを知っています。1 つの道の合計は、パケットが出ていくリンクのコストを足したものです。コストはルータの下に書いてあります。R1 の R2 向けのコストを選び、2 つの道をそれぞれ足してみてください。',
    },
    ask: ASK,
    options: [
      { id: 'r2', label: VIA_R2 },
      { id: 'r3', label: VIA_R3 },
      { id: 'r2+r3', label: VIA_BOTH },
    ],
    action: SEND,
    before: (cost) => ({ protocol: 'ospf', r1CostTowardR2: cost }),
    after: (cost) => ({ protocol: 'ospf', r1CostTowardR2: cost }),
    why: (cost) => {
      const topology = buildDynamicRoutingTopology({ protocol: 'ospf', r1CostTowardR2: cost });
      const answer = answerTo('ospf-cost', cost);
      const sums = {
        en: `Through R2: ${costSum(topology, 'r2')}. Through R3: ${costSum(topology, 'r3')}. `,
        ja: `R2 経由は ${costSum(topology, 'r2')}、R3 経由は ${costSum(topology, 'r3')}。`,
      };
      if (answer === 'r2+r3') {
        return {
          en: `${sums.en}The totals are equal, so OSPF keeps both ways, and each flow of packets goes by one of them.`,
          ja: `${sums.ja}合計が同じなので、OSPF は両方の道を残し、通信（フロー）ごとにどちらか 1 つを使います。`,
        };
      }
      const winner = answer.toUpperCase();
      return {
        en: `${sums.en}The lowest total wins, so R1 uses ${winner}. Both ways are 2 hops: RIP could not have chosen between them.`,
        ja: `${sums.ja}合計が小さいほうが選ばれるので、R1 は ${winner} を使います。どちらの道も 2 ホップなので、RIP なら区別できませんでした。`,
      };
    },
  },
  {
    id: 'ospf-failure',
    protocol: 'ospf',
    setsCost: false,
    startCost: 1,
    scene: {
      en: 'R1 sends through R2, the cheaper way. Now the link beyond R2, between R2 and R4, breaks. R1’s own link to R2 still works.',
      ja: 'R1 はコストの小さい R2 経由で送っています。ここで、R2 の先の R2–R4 のリンクが切れます。R1 と R2 の間のリンクは無事です。',
    },
    ask: ASK_AFTER,
    options: [
      {
        id: 'r2',
        label: { en: 'Still R2: that link works', ja: 'R2 のまま（リンクは無事だから）' },
      },
      { id: 'r3', label: VIA_R3 },
      {
        id: 'none',
        label: { en: 'Nobody: C2 is out of reach', ja: 'だれにも渡せない（届かない）' },
      },
    ],
    action: FAIL('R2–R4'),
    before: () => ({ protocol: 'ospf' }),
    after: () => ({ protocol: 'ospf', down: ['e-r2-r4'] }),
    why: () => {
      const topology = buildDynamicRoutingTopology({ protocol: 'ospf', down: ['e-r2-r4'] });
      return {
        en: `R1 is told about links it is not attached to. Without R2–R4, the cheapest way left is through R3: ${costSum(topology, 'r3')}.`,
        ja: `R1 には、自分につながっていないリンクのことも知らされます。R2–R4 がなくなると、残っている中でいちばん安いのは R3 経由の ${costSum(topology, 'r3')} です。`,
      };
    },
    how: {
      en: 'How OSPF gets there: R2 and R4 each announce at once that the link is gone, in a link-state advertisement (LSA). Every router passes it on, then works out its cheapest ways again (SPF). Nobody waits for a periodic update. If the link stayed up and a router only fell silent, its neighbours would wait 40 seconds on usual Ethernet settings.',
      ja: 'OSPF はどうやって切り替える？：R2 と R4 が、リンクがなくなったことをリンクステート広告（LSA）ですぐに知らせます。受け取ったルータは次のルータへ回し、いちばん安い道を計算し直します（SPF）。定期的な更新を待つことはありません。リンクは生きたままルータだけが黙ったときは、イーサネットのふつうの設定で 40 秒待ちます。',
    },
  },
  {
    id: 'bgp-policy',
    protocol: 'bgp',
    setsCost: false,
    startCost: 1,
    scene: {
      en: 'Now each router is a network of its own, an AS (its number is under the router), and they speak BGP. R1 has two routes to C2’s network. It gives the one from R2 LOCAL_PREF 200 and the one from R3 LOCAL_PREF 100. Both cross 2 ASes.',
      ja: '今度はルータ 1 台ずつが別々のネットワーク（AS。番号はルータの下）で、BGP で経路を教え合います。R1 は C2 のネットワークへの経路を 2 つ持っています。R2 からの経路には LOCAL_PREF 200、R3 からの経路には LOCAL_PREF 100 を付けました。どちらも通る AS は 2 つです。',
    },
    ask: ASK,
    options: [
      { id: 'r2', label: { en: 'R2 (LOCAL_PREF 200)', ja: 'R2（LOCAL_PREF 200）' } },
      { id: 'r3', label: { en: 'R3 (LOCAL_PREF 100)', ja: 'R3（LOCAL_PREF 100）' } },
      { id: 'r2+r3', label: VIA_BOTH },
    ],
    action: SEND,
    before: () => ({ protocol: 'bgp' }),
    after: () => ({ protocol: 'bgp' }),
    why: () => ({
      en: 'LOCAL_PREF comes first in the list, and the higher one wins: 200 beats 100. It says what the network’s owner prefers; it is not a cost, where lower is better. The comparison stops there, so no later line counts.',
      ja: 'LOCAL_PREF はリストのいちばん上にあり、大きいほうが勝ちます。200 は 100 より上です。これはネットワークの持ち主の「こちらがいい」という希望で、小さいほどよいコストとは逆です。比べるのはここで終わりなので、下の行は関係しません。',
    }),
  },
  {
    id: 'bgp-igp',
    protocol: 'bgp',
    setsCost: true,
    startCost: 5,
    scene: {
      en: 'Now R1, R2 and R3 are one AS, with OSPF running inside it. R2 and R3 have both learned C2’s network from R4’s AS and told R1. The two routes are equal from LOCAL_PREF down to eBGP/iBGP. R2 has the lower BGP Identifier. Choose R1’s OSPF cost toward R2, then go down the list.',
      ja: '今度は R1・R2・R3 が 1 つの AS で、その中では OSPF が動いています。R2 と R3 は、どちらも R4 の AS から C2 のネットワークを教わり、R1 に伝えました。2 つの経路は、LOCAL_PREF から eBGP／iBGP まで同じです。BGP Identifier は R2 のほうが小さいです。R1 の R2 向けの OSPF コストを選び、リストを上からたどってください。',
    },
    ask: ASK,
    options: [
      { id: 'r2', label: VIA_R2 },
      { id: 'r3', label: VIA_R3 },
      { id: 'r2+r3', label: VIA_BOTH },
    ],
    action: SEND,
    before: (cost) => ({ protocol: 'bgp', oneAs: true, r1CostTowardR2: cost }),
    after: (cost) => ({ protocol: 'bgp', oneAs: true, r1CostTowardR2: cost }),
    why: (cost) => {
      const { steps } = r1BgpDecision({ protocol: 'bgp', oneAs: true, r1CostTowardR2: cost });
      const valuesOf = (id: string) =>
        steps.find((step) => step.id === id)?.values.map((entry) => entry.value) ?? [];
      const [viaR2, viaR3] = valuesOf('igp-cost');
      const costs = {
        en: `By OSPF, the next hop R2 learned (R4’s address on the R2–R4 link) is ${viaR2} away from R1, and the one R3 learned is ${viaR3} away. `,
        ja: `OSPF で測ると、R2 が教わった次ホップ（R2–R4 のリンクにある R4 のアドレス）は R1 からコスト ${viaR2}、R3 が教わった次ホップはコスト ${viaR3} です。`,
      };
      const [idR2, idR3] = valuesOf('identifier');
      if (idR2 !== undefined) {
        return {
          en: `${costs.en}That is a tie, so the next line decides: the lower BGP Identifier, ${idR2} (R2) against ${idR3} (R3). BGP uses one route, unless the router is set to share.`,
          ja: `${costs.ja}同じなので、次の行で決まります。BGP Identifier の小さいほう、R2 の ${idR2} です（R3 は ${idR3}）。負荷を分ける設定をしないかぎり、BGP が使う経路は 1 つです。`,
        };
      }
      if (answerTo('bgp-igp', cost) === 'r3') {
        return {
          en: `${costs.en}The nearer exit wins: R3. R2’s lower BGP Identifier (2.2.2.2) would have won the next line, but the comparison never gets there.`,
          ja: `${costs.ja}近い出口の R3 が勝ちます。次の行なら BGP Identifier の小さい R2（2.2.2.2）が勝ちましたが、比べるのはそこまで進みません。`,
        };
      }
      return {
        en: `${costs.en}The nearer exit wins: R2. Try a cost above 3 to move the traffic.`,
        ja: `${costs.ja}近い出口の R2 が勝ちます。コストを 3 より大きくすると、通信が動きます。`,
      };
    },
  },
  {
    id: 'bgp-failure',
    protocol: 'bgp',
    setsCost: false,
    startCost: 1,
    scene: {
      en: 'Back to one AS per router. R1 sends through R2, whose route has LOCAL_PREF 200; R3’s has 100. Now the link between R2 and R4 breaks.',
      ja: 'ルータ 1 台が 1 つの AS の形に戻ります。R1 は LOCAL_PREF 200 の R2 経由で送っています（R3 の経路は 100）。ここで R2–R4 のリンクが切れます。',
    },
    ask: ASK_AFTER,
    options: [
      {
        id: 'r2',
        label: { en: 'Still R2: LOCAL_PREF 200 wins', ja: 'R2 のまま（LOCAL_PREF 200 が勝つ）' },
      },
      { id: 'r3', label: VIA_R3 },
      {
        id: 'none',
        label: { en: 'Nobody: C2 is out of reach', ja: 'だれにも渡せない（届かない）' },
      },
    ],
    action: FAIL('R2–R4'),
    before: () => ({ protocol: 'bgp' }),
    after: () => ({ protocol: 'bgp', down: ['e-r2-r4'] }),
    why: () => ({
      en: 'R2 no longer has a route to C2’s network to offer, so R1 is left with R3’s. LOCAL_PREF only ranks the routes that exist: with one route there is nothing to compare, and 100 is enough.',
      ja: 'R2 には、C2 のネットワークへ教えられる経路がもうありません。R1 に残るのは R3 の経路だけです。LOCAL_PREF は、今ある経路に順位を付けるだけです。1 つしかなければ比べる相手がなく、100 でも選ばれます。',
    }),
    how: {
      en: 'How BGP gets there: R2 sends R1 an UPDATE message that withdraws the route. R1 had kept R3’s route all along, so it switches to it at once. If R4 had only fallen silent, R2 would first wait for the session’s hold time to run out (the RFC suggests 90 seconds).',
      ja: 'BGP はどうやって切り替える？：R2 が、その経路を取り消す UPDATE メッセージを R1 に送ります。R1 は R3 の経路もずっと持っていたので、すぐに切り替わります。R4 がただ黙っただけのときは、R2 はまずセッションのホールドタイムが切れるのを待ちます（RFC が勧める値は 90 秒）。',
    },
  },
];

export function questionsOf(protocol: DynamicProtocol): readonly LessonQuestion[] {
  return QUESTIONS.filter((question) => question.protocol === protocol);
}

export function lessonQuestion(id: QuestionId): LessonQuestion {
  return QUESTIONS.find((question) => question.id === id)!;
}

/** The right answer, read from the route R1 has once the action has been taken. */
export function answerTo(id: QuestionId, cost = lessonQuestion(id).startCost): Handover {
  const routers = r1HandsTo(buildDynamicRoutingTopology(lessonQuestion(id).after(cost)));
  return routers.length === 0 ? 'none' : (routers.join('+') as Handover);
}

/** R1's BGP decision for C2's network, step by step, as the simulator takes it. */
export function r1BgpDecision(setup: LessonSetup) {
  return bgpProtocol.explainDecision(buildDynamicRoutingTopology(setup), 'r1', C2_NETWORK);
}

/** The devices from C1 to C2; R2 and R3 are side by side, with no link between them. */
const ORDER = ['c1', 'r1', 'r2', 'r3', 'r4', 'c2'];

/**
 * What is written under each router: the figure the protocol reads off a link
 * toward C2, and the router's AS.
 */
export function routerNotes(topology: NetworkTopology): ReadonlyMap<string, readonly string[]> {
  const notes = new Map<string, readonly string[]>();
  for (const node of topology.nodes) {
    if (node.data.role !== 'router') continue;
    // Toward C2: the links whose other end comes later on the way.
    const onward = topology.edges
      .filter((edge) => edge.source === node.id || edge.target === node.id)
      .map((edge) => ({ edge, to: edge.source === node.id ? edge.target : edge.source }))
      .filter(({ to }) => ORDER.indexOf(to) > ORDER.indexOf(node.id));
    const lines = [
      ...(node.data.bgpConfig ? [`AS${node.data.bgpConfig.localAs}`] : []),
      ...onward.flatMap(({ edge, to }) => {
        const way = `→${to.toUpperCase()}`;
        const bps = edge.data?.link?.bandwidthBps;
        if (bps !== undefined) return [`${way} ${speedText(bps)}`];
        if (node.data.ospfConfig) return [`${way} cost ${costToward(topology, node.id, to)}`];
        return [];
      }),
    ];
    if (lines.length > 0) notes.set(node.id, lines);
  }
  return notes;
}
