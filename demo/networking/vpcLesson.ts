/**
 * The cloud-network (VPC) lesson (REQ-374): a VPC's parts — subnets, route
 * tables, an internet gateway, a NAT gateway, a security group — as devices
 * of the simulator, five connections whose end the learner predicts, and the
 * settings the learner then changes (REQ-681).
 */
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { Bilingual, Challenge } from '../components/LessonChallenges';
import { simChallenge } from './simChallengeKit';
import type { InFlightPacket, TcpSegment } from '../../src/types/packets';
import type { PacketTrace } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';

export const PUBLIC_IP = '198.51.100.1';
export const USER_IP = '198.51.100.20';

const ports = (count: number, group: number) =>
  Array.from({ length: count }, (_, index) => ({
    id: `p${index}`,
    name: `fa0/${index}`,
    macAddress: `02:00:00:0${group}:00:0${index}`,
  }));

/** What the learner sets once the predictions are done. */
export interface VpcSettings {
  /** The TCP ports the filter lets in from the internet. */
  readonly inbound: readonly number[];
  /** A security group remembers connections; a network ACL does not. */
  readonly remembers: boolean;
  /** Whether the private subnet has a default route, to the NAT gateway. */
  readonly privateRoute: boolean;
}

export const VPC_START: VpcSettings = { inbound: [80], remembers: true, privateRoute: true };

/**
 * The VPC 10.0.0.0/16: a public subnet (web, NAT gateway) and a private one
 * (db). The internet gateway maps the public address's port 80 to web and,
 * as its security group, lets in only TCP 80. The subnets are labelled in
 * `locale`, short enough for a switch's box.
 */
export function vpcTopology(
  locale: 'en' | 'ja' = 'en',
  settings: VpcSettings = VPC_START,
): NetworkTopology {
  const ja = locale === 'ja';
  return {
    nodes: [
      {
        id: 'user',
        type: 'client',
        position: { x: 40, y: 200 },
        data: {
          label: ja ? '利用者' : 'user',
          role: 'client',
          layerId: 'l7',
          ip: USER_IP,
          mac: '02:00:00:00:00:20',
        },
      },
      {
        id: 'igw',
        type: 'router',
        position: { x: 230, y: 200 },
        data: {
          label: 'internet GW',
          role: 'router',
          layerId: 'l3',
          // A security group remembers what it let through, in either direction.
          statefulFirewall: settings.remembers,
          interfaces: [
            {
              id: 'out',
              name: 'out',
              ipAddress: PUBLIC_IP,
              prefixLength: 24,
              macAddress: '02:00:00:00:01:01',
              nat: 'outside',
              // The security group: from the internet, only the listed TCP ports come in.
              inboundAcl: [
                ...settings.inbound.map((port, at) => ({
                  id: `sg-${port}`,
                  priority: 10 + at,
                  action: 'permit' as const,
                  protocol: 'tcp' as const,
                  dstPort: port,
                  description: `TCP ${port}`,
                })),
                {
                  id: 'sg-rest',
                  priority: 100,
                  action: 'deny',
                  protocol: 'any',
                  description: 'everything else',
                },
              ],
              outboundAcl: [
                {
                  id: 'sg-out',
                  priority: 10,
                  action: 'permit',
                  protocol: 'any',
                  description: 'out',
                },
              ],
            },
            {
              id: 'in',
              name: 'in',
              ipAddress: '10.0.1.1',
              prefixLength: 24,
              macAddress: '02:00:00:00:01:02',
              nat: 'inside',
            },
          ],
          // The public address belongs to web: its ports 80 and 22 lead there. Whether
          // they get in is the security group's call.
          portForwardingRules: [
            { proto: 'tcp', externalPort: 80, internalIp: '10.0.1.10', internalPort: 80 },
            { proto: 'tcp', externalPort: 22, internalIp: '10.0.1.10', internalPort: 22 },
          ],
          staticRoutes: [{ destination: '10.0.2.0/24', nextHop: '10.0.1.30' }],
        },
      },
      {
        id: 'sw-public',
        type: 'switch',
        position: { x: 420, y: 200 },
        data: {
          label: ja ? '公開' : 'public',
          role: 'switch',
          layerId: 'l2',
          ports: ports(3, 1),
        },
      },
      {
        id: 'web',
        type: 'server',
        position: { x: 600, y: 90 },
        data: {
          label: 'web',
          role: 'server',
          layerId: 'l7',
          ip: '10.0.1.10',
          mac: '02:00:00:00:02:10',
        },
      },
      {
        id: 'natgw',
        type: 'router',
        position: { x: 600, y: 290 },
        data: {
          label: 'NAT GW',
          role: 'router',
          layerId: 'l3',
          interfaces: [
            {
              id: 'pub',
              name: 'pub',
              ipAddress: '10.0.1.30',
              prefixLength: 24,
              macAddress: '02:00:00:00:03:01',
              nat: 'outside',
            },
            {
              id: 'priv',
              name: 'priv',
              ipAddress: '10.0.2.1',
              prefixLength: 24,
              macAddress: '02:00:00:00:03:02',
              nat: 'inside',
            },
          ],
          // The private subnet's route table: everything else goes out through the gateway.
          staticRoutes: settings.privateRoute
            ? [{ destination: '0.0.0.0/0', nextHop: '10.0.1.1' }]
            : [],
        },
      },
      {
        id: 'sw-private',
        type: 'switch',
        position: { x: 780, y: 290 },
        data: {
          label: ja ? '非公開' : 'private',
          role: 'switch',
          layerId: 'l2',
          ports: ports(2, 2),
        },
      },
      {
        id: 'db',
        type: 'server',
        position: { x: 940, y: 290 },
        data: {
          label: 'db',
          role: 'server',
          layerId: 'l7',
          ip: '10.0.2.10',
          mac: '02:00:00:00:04:10',
        },
      },
    ],
    edges: [
      { id: 'e-user', source: 'user', target: 'igw', targetHandle: 'out' },
      { id: 'e-igw', source: 'igw', target: 'sw-public', sourceHandle: 'in', targetHandle: 'p0' },
      { id: 'e-web', source: 'sw-public', target: 'web', sourceHandle: 'p1' },
      {
        id: 'e-natgw',
        source: 'sw-public',
        target: 'natgw',
        sourceHandle: 'p2',
        targetHandle: 'pub',
      },
      {
        id: 'e-private',
        source: 'natgw',
        target: 'sw-private',
        sourceHandle: 'priv',
        targetHandle: 'p0',
      },
      { id: 'e-db', source: 'sw-private', target: 'db', sourceHandle: 'p1' },
    ],
    areas: [],
    routeTables: new Map(),
  } as NetworkTopology;
}

export type VpcCaseId = 'web-in' | 'db-out' | 'reply-in' | 'db-in' | 'ssh-in';

/** Where a connection ends and why. */
export type VpcFate = 'arrives' | 'filter' | 'no-mapping' | 'no-route';
export const VPC_FATES: readonly VpcFate[] = ['arrives', 'filter', 'no-mapping', 'no-route'];

/** The outside port the simulator's NAT gives db's connection, the first it hands out. */
export const REPLY_PORT = 1024;

export interface VpcCase {
  readonly id: VpcCaseId;
  readonly from: string;
  readonly fromIp: string;
  readonly to: string;
  readonly toIp: string;
  readonly port: number;
  readonly situation: { readonly en: string; readonly ja: string };
  readonly fate: VpcFate;
  /** fate === 'arrives'; kept for the exam pool that predates `fate`. */
  readonly arrives: boolean;
  readonly explain: { readonly en: string; readonly ja: string };
}

export const VPC_CASES: readonly VpcCase[] = [
  {
    id: 'web-in',
    from: 'user',
    fromIp: USER_IP,
    to: 'web',
    toIp: PUBLIC_IP,
    port: 80,
    situation: {
      en: 'An internet user opens http://198.51.100.1/ — web’s public address.',
      ja: 'インターネットの利用者が http://198.51.100.1/（web の公開アドレス）を開きます。',
    },
    fate: 'arrives',
    arrives: true,
    explain: {
      en: 'The security group lets TCP 80 in, and the internet gateway maps the public address to web’s private one, 10.0.1.10. In a cloud this is the instance’s public (elastic) IP.',
      ja: 'セキュリティグループが TCP 80 を通し、インターネットゲートウェイが公開アドレスを web のプライベートアドレス 10.0.1.10 に書き換えます。クラウドでは、インスタンスの公開 IP（Elastic IP）にあたります。',
    },
  },
  {
    id: 'db-out',
    from: 'db',
    fromIp: '10.0.2.10',
    to: 'user',
    toIp: USER_IP,
    port: 443,
    situation: {
      en: 'db, in the private subnet, connects out to the internet (for an update).',
      ja: '非公開サブネットの db が、インターネットへ接続します（更新を取りにいく）。',
    },
    fate: 'arrives',
    arrives: true,
    explain: {
      en: 'The private subnet’s route table sends it to the NAT gateway, which puts its own address on it; the internet gateway then puts the public one. The reply can come back, but nobody outside can start a connection to db. Here one gateway address, 198.51.100.1, is shared by everything going out; in a cloud the NAT gateway has its own public (elastic) IP, separate from web’s.',
      ja: '非公開サブネットのルートテーブルが NAT ゲートウェイへ送り、NAT ゲートウェイが自分のアドレスに、インターネットゲートウェイが公開アドレスに書き換えます。返事は戻れますが、外から db に接続を始めることはできません。ここでは外へ出る通信がすべてゲートウェイの 1 つのアドレス 198.51.100.1 を共有していますが、クラウドでは NAT ゲートウェイが web とは別の、自分専用の公開 IP（Elastic IP）を持ちます。',
    },
  },
  {
    id: 'reply-in',
    from: 'user',
    fromIp: USER_IP,
    to: 'db',
    toIp: PUBLIC_IP,
    port: REPLY_PORT,
    situation: {
      en: `The internet host answers that request of db’s: TCP from port 443 to ${PUBLIC_IP}:${REPLY_PORT}, the address and port db’s packet went out with. No inbound rule names port ${REPLY_PORT}.`,
      ja: `インターネットの相手が、その db の要求に返事をします。TCP の 443 番から ${PUBLIC_IP}:${REPLY_PORT}（db のパケットが出ていったときのアドレスとポート）宛てです。受信ルールに ${REPLY_PORT} 番はありません。`,
    },
    fate: 'arrives',
    arrives: true,
    explain: {
      en: 'A security group is stateful: it remembered db’s connection on the way out, so the answer to it comes in without a rule. The two gateways remember their rewrites too, and turn the destination back into 10.0.1.30 and then 10.0.2.10. A network ACL, the subnet’s filter, remembers nothing: there you must allow the answers’ ports yourself.',
      ja: 'セキュリティグループはステートフルです。db の接続が出ていったことを覚えているので、その返事はルールがなくても入れます。2 つのゲートウェイも書き換えを覚えていて、宛先を 10.0.1.30、10.0.2.10 の順に戻します。サブネットのフィルタであるネットワーク ACL は何も覚えないので、返事のポートも自分で許可する必要があります。',
    },
  },
  {
    id: 'db-in',
    from: 'user',
    fromIp: USER_IP,
    to: 'db',
    toIp: '10.0.2.10',
    port: 80,
    situation: {
      en: 'An internet user tries to connect straight to db at 10.0.2.10, on port 80 (which the security group allows).',
      ja: 'インターネットの利用者が、db（10.0.2.10）の 80 番（セキュリティグループが通す番号）に直接つなごうとします。',
    },
    fate: 'no-mapping',
    arrives: false,
    explain: {
      en: 'A private address has no mapping at the internet gateway, so nothing comes in (on the real internet, 10.0.0.0/8 is not even routed). That is what “private subnet” means.',
      ja: 'プライベートアドレスにはインターネットゲートウェイの対応づけがないので、入れません（本物のインターネットでは、10.0.0.0/8 はそもそも経路に載りません）。これが「非公開サブネット」の意味です。',
    },
  },
  {
    id: 'ssh-in',
    from: 'user',
    fromIp: USER_IP,
    to: 'web',
    toIp: PUBLIC_IP,
    port: 22,
    situation: {
      en: 'An internet user tries SSH (TCP 22) to web’s public address.',
      ja: 'インターネットの利用者が、web の公開アドレスに SSH（TCP 22）でつなごうとします。',
    },
    fate: 'filter',
    arrives: false,
    explain: {
      en: 'The public address does lead to web on port 22, but the security group lets in only TCP 80, so TCP 22 is stopped before it reaches web. Open SSH only to an administrator’s address, never to everyone.',
      ja: '公開アドレスの 22 番も web へつながってはいますが、セキュリティグループが通すのは TCP 80 だけなので、TCP 22 は web に届く前に止められます。SSH を開けるなら管理者のアドレスだけにし、全員には開けません。',
    },
  },
];

/** A TCP SYN for one situation. */
export function vpcSyn(situation: VpcCase): InFlightPacket {
  return {
    id: `vpc-${situation.id}-${Date.now()}`,
    srcNodeId: situation.from,
    dstNodeId: situation.to,
    currentDeviceId: situation.from,
    ingressPortId: '',
    path: [],
    timestamp: Date.now(),
    frame: {
      layer: 'L2',
      srcMac: '02:00:00:00:00:99',
      dstMac: '00:00:00:00:00:00',
      etherType: 0x0800,
      payload: {
        layer: 'L3',
        srcIp: situation.fromIp,
        dstIp: situation.toIp,
        ttl: 64,
        protocol: 6,
        payload: {
          layer: 'L4',
          srcPort: 40000,
          dstPort: situation.port,
          seq: 0,
          ack: 0,
          flags: { syn: true, ack: false, fin: false, rst: false, psh: false, urg: false },
          payload: { layer: 'raw', data: '' },
        },
      },
    },
  } as InFlightPacket;
}

/** The answer to db's request: from the port it asked, to the port its packet left with. */
function vpcReply(situation: VpcCase): InFlightPacket {
  const packet = vpcSyn(situation);
  const segment = packet.frame.payload.payload as TcpSegment;
  return {
    ...packet,
    frame: {
      ...packet.frame,
      payload: {
        ...packet.frame.payload,
        payload: { ...segment, srcPort: 443, ack: 1, flags: { ...segment.flags, ack: true } },
      },
    },
  };
}

/**
 * Sends one connection on an empty network and returns its trace. An answer
 * needs the request it answers, so db's request goes out first.
 */
export async function sendVpcCase(
  engine: Pick<SimulationEngine, 'clear' | 'send' | 'getState'>,
  situation: VpcCase,
): Promise<PacketTrace | null> {
  engine.clear();
  if (situation.id === 'reply-in')
    await engine.send(vpcSyn(VPC_CASES.find((candidate) => candidate.id === 'db-out')!));
  const packet = situation.id === 'reply-in' ? vpcReply(situation) : vpcSyn(situation);
  await engine.send(packet);
  return engine.getState().traces.find((trace) => trace.packetId === packet.id) ?? null;
}

const FATE_OF_REASON: Readonly<Record<string, VpcFate>> = {
  'acl-deny': 'filter',
  'no-nat-entry': 'no-mapping',
  'no-route': 'no-route',
};

/** What happened to a situation's packet: where it ended, and each address rewrite on the way. */
export function readVpcTrace(trace: PacketTrace) {
  // An ICMP error may follow the drop, on its way back to the sender.
  const drop = trace.hops.find((hop) => hop.event === 'drop');
  const last = drop ?? trace.hops[trace.hops.length - 1];
  const arrived = !drop && trace.status === 'delivered';
  return {
    arrived,
    fate: arrived ? ('arrives' as const) : FATE_OF_REASON[drop?.reason ?? ''],
    endedAt: last?.nodeLabel ?? '',
    reason: drop ? (drop.reason ?? '') : null,
    rewrites: trace.hops.flatMap((hop) =>
      hop.natTranslation
        ? [
            hop.natTranslation.type === 'dnat'
              ? `${hop.nodeLabel}: ${hop.natTranslation.preDstIp} → ${hop.natTranslation.postDstIp}`
              : `${hop.nodeLabel}: ${hop.natTranslation.preSrcIp} → ${hop.natTranslation.postSrcIp}`,
          ]
        : [],
    ),
  };
}

export type VpcOutcome = ReturnType<typeof readVpcTrace>;

/** What each connection did on the network with the present settings. */
export type VpcRuns = Readonly<Partial<Record<VpcCaseId, VpcOutcome>>>;

const goal = (en: string, ja: string): Bilingual => ({ en, ja });

/** The challenges of the setting-up part, reached by the simulator's traces (REQ-681). */
export function vpcChallenges(settings: VpcSettings, runs: VpcRuns): Challenge[] {
  const rules = settings.inbound.map((port) => `TCP ${port}`).join(', ') || '—';
  return [
    simChallenge({
      id: 'ssh-not-http',
      goal: goal(
        'Let SSH in to web and keep HTTP out. Send both to show it.',
        'web への SSH は通し、HTTP は止めてください。両方を送って確かめます。',
      ),
      hint: goal(
        'The internet gateway already maps both ports to web. Which device decides between them?',
        'インターネットゲートウェイは、どちらのポートも web に対応づけています。通すかどうかを決めているのはどれでしょう。',
      ),
      placeholder: goal('The filter decides by port.', 'フィルタがポートで決めます。'),
      facts: runs['ssh-in']?.fate === 'arrives' && runs['web-in']?.fate === 'filter' ? rules : null,
      why: (listed) =>
        goal(
          `The inbound rules list ${listed} only. Both connections have the same addresses and the same mapping; the destination port alone decides.`,
          `受信ルールにあるのは ${listed} だけです。2 つの接続はアドレスも対応づけも同じで、宛先ポートだけが結果を分けました。`,
        ),
    }),
    simChallenge({
      id: 'answer-lost',
      goal: goal(
        'Make db’s request reach the internet but its answer be stopped. Send both.',
        'db の要求はインターネットに届くのに、返事は止められるようにしてください。両方を送ります。',
      ),
      hint: goal(
        'No rule names the answer’s port. Why does it usually come in anyway?',
        '返事のポートを許すルールはありません。ふだん入れるのはなぜでしょう。',
      ),
      placeholder: goal('The answer needs a memory or a rule.', '返事には記憶かルールが必要です。'),
      facts:
        runs['db-out']?.fate === 'arrives' && runs['reply-in']?.fate === 'filter'
          ? runs['reply-in'].endedAt
          : null,
      why: (at) =>
        goal(
          `Without memory the filter at ${at} judges the answer like any new packet, and no rule names port ${REPLY_PORT}. db sees only a timeout, though its request arrived. That is the usual trap with a network ACL.`,
          `記憶がないと、${at} のフィルタは返事も新しいパケットと同じように調べます。${REPLY_PORT} 番のルールはないので止まります。要求は届いたのに、db からはタイムアウトにしか見えません。ネットワーク ACL でよくある落とし穴です。`,
        ),
    }),
    simChallenge({
      id: 'db-offline',
      goal: goal(
        'Cut db off from the internet while web still serves HTTP. Send both.',
        'web の HTTP は動かしたまま、db をインターネットに出られなくしてください。両方を送ります。',
      ),
      hint: goal(
        'What tells db’s packet to go to the internet at all?',
        'db のパケットをインターネットへ向かわせているのは何でしょう。',
      ),
      placeholder: goal('A route decides where it goes.', '行き先は経路が決めます。'),
      facts:
        runs['db-out']?.fate === 'no-route' && runs['web-in']?.fate === 'arrives'
          ? runs['db-out'].endedAt
          : null,
      why: (at) =>
        goal(
          `With no default route, ${at} has nowhere to send a packet for ${USER_IP} and drops it. The public subnet has its own routes, so web does not notice: each subnet has its own route table.`,
          `デフォルトルートがないので、${at} は ${USER_IP} 宛てのパケットの送り先がなく、捨てます。公開サブネットには自分の経路があるので、web には影響しません。ルートテーブルはサブネットごとに別です。`,
        ),
    }),
  ];
}
