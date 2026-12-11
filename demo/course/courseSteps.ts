import type { NetworkTopology } from '../../src/types/topology';

export type CourseLocale = 'en' | 'ja';

/** What the step's one packet is meant to do. Both are lessons. */
export type CourseOutcome = 'deliver' | 'drop';

export interface CourseCopy {
  /** Short name, shown in the step list. */
  readonly title: string;
  /** What this step is about, in one sentence. */
  readonly goal: string;
  /** The single thing to do, phrased as an instruction. */
  readonly task: string;
  /**
   * The one idea of the step, in plain words and short enough to be read by a
   * learner who reads nothing else. Shown first and largest once the packet
   * has run.
   */
  readonly headline: string;
  /** What happened and why, after the headline: short sentences, one idea each. */
  readonly points: readonly string[];
  /**
   * What a beginner does not need yet but a later lesson relies on, behind a
   * toggle that starts closed.
   */
  readonly more: readonly string[];
  /**
   * Said first when a later send of the step went differently from the first,
   * as step 3's second send asks nothing (REQ-588).
   */
  readonly again?: string;
}

/**
 * A prediction asked before the send (REQ-586). The right choice is read from
 * the run, never written down: `ends-at` is the device where the packet ended,
 * `reaches` is whether the packet itself reached that device (`yes` / `no`).
 */
export interface CoursePrediction {
  readonly question: Record<CourseLocale, string>;
  readonly choices: readonly {
    readonly id: string;
    readonly label: Record<CourseLocale, string>;
  }[];
  readonly judge:
    | { readonly kind: 'ends-at' }
    | { readonly kind: 'reaches'; readonly nodeId: string };
}

/**
 * Something the step's text mentions that the library's device boxes do not
 * draw: a router's two addresses, a host's MAC address. Drawn under the box.
 */
export interface DiagramNote {
  readonly nodeId: string;
  readonly place: 'below' | 'below-left' | 'below-right';
  readonly text: string;
}

export interface CourseStep {
  readonly id: string;
  readonly topology: NetworkTopology;
  readonly from: string;
  readonly to: string;
  readonly expect: CourseOutcome;
  /**
   * The ways the learner may choose to send, the first chosen to begin with.
   * A step that offers more than one asks which row of the routing table each
   * will use before it is sent (REQ-461).
   */
  readonly sends?: readonly { readonly from: string; readonly to: string }[];
  readonly notes?: readonly DiagramNote[];
  readonly predict?: CoursePrediction;
  /** The switch whose MAC table the step draws under its box (REQ-587). */
  readonly macTable?: { readonly switchId: string };
  readonly copy: Record<CourseLocale, CourseCopy>;
}

/** Every host in the course is a PC, and is drawn as one. */
function host(id: string, label: string, ip: string, mac: string, x: number, y: number) {
  return {
    id,
    type: 'client',
    position: { x, y },
    data: { label, role: 'client', layerId: 'l7' as const, ip, mac },
  };
}

function switchNode(id: string, label: string, x: number, y: number, portCount: number) {
  return {
    id,
    type: 'switch',
    position: { x, y },
    data: {
      label,
      role: 'switch' as const,
      layerId: 'l2' as const,
      ports: Array.from({ length: portCount }, (_, index) => ({
        id: `p${index}`,
        name: `fa0/${index}`,
        macAddress: `00:00:00:0${index}:00:0${index}`,
      })),
    },
  };
}

function topology(nodes: NetworkTopology['nodes'], edges: NetworkTopology['edges']) {
  return { nodes, edges, areas: [], routeTables: new Map() } satisfies NetworkTopology;
}

const ROUTER = {
  id: 'router',
  type: 'router',
  position: { x: 430, y: 200 },
  data: {
    label: 'Router',
    role: 'router' as const,
    layerId: 'l3' as const,
    interfaces: [
      {
        id: 'eth0',
        name: 'eth0',
        ipAddress: '10.0.0.1',
        prefixLength: 24,
        macAddress: '00:00:00:09:00:00',
      },
      {
        id: 'eth1',
        name: 'eth1',
        ipAddress: '192.168.1.1',
        prefixLength: 24,
        macAddress: '00:00:00:09:00:01',
      },
    ],
    staticRoutes: [
      { destination: '10.0.0.0/24', nextHop: 'direct' },
      { destination: '192.168.1.0/24', nextHop: 'direct' },
    ],
  },
};

/** The router's address on each side, drawn where that side's cable leaves it. */
const ROUTER_NOTES: readonly DiagramNote[] = [
  { nodeId: 'router', place: 'below-left', text: '← 10.0.0.1' },
  { nodeId: 'router', place: 'below-right', text: '192.168.1.1 →' },
];

/**
 * Six steps, each one network you can read at a glance and one thing to press.
 *
 * The order is the argument: two machines on a wire, then the box that joins
 * more of them, then why that box is not enough, then the box that is. Step 4
 * is meant to fail, and says so first — a beginner who sees an unexplained
 * error decides the tool is broken rather than that the network is.
 */
export const COURSE_STEPS: readonly CourseStep[] = [
  {
    id: 'two-machines',
    topology: topology(
      [
        host('pc-a', 'PC-A', '10.0.0.11', 'aa:00:00:00:00:01', 170, 200),
        host('pc-b', 'PC-B', '10.0.0.12', 'aa:00:00:00:00:02', 620, 200),
      ],
      [{ id: 'e1', source: 'pc-a', target: 'pc-b', type: 'smoothstep' }],
    ),
    from: 'pc-a',
    to: 'pc-b',
    expect: 'deliver',
    copy: {
      en: {
        title: 'Two machines on a wire',
        goal: 'The smallest network there is: two machines joined by one cable.',
        task: 'Send a **packet** (one small parcel of data) from PC-A to PC-B. The round mark that moves across the picture is the packet.',
        headline: 'An IP address is a machine’s address.',
        points: [
          'The number under PC-A, 10.0.0.11, and the one under PC-B, 10.0.0.12, are **IP addresses**.',
          'A packet is delivered to an address, the way a letter is.',
          'Both addresses start with the same three numbers, 10.0.0.',
          'That means the two machines are on the **same network**, so one reaches the other directly, with nothing in between.',
        ],
        more: [
          'This split — the first three numbers name the network, the last number names the machine — is written /24. It goes after the address: 10.0.0.11/24. The picture now shows it that way.',
          'The same thing can be written as the mask 255.255.255.0. Later lessons and the final test use both.',
        ],
      },
      ja: {
        title: '2台をつなぐ',
        goal: '一番小さいネットワークです。2台のPCをケーブル1本でつないでいます。',
        task: 'PC-A から PC-B へ、**パケット**（送るデータのひとかたまり）を送ってみましょう。図の中を動く丸い印がパケットです。',
        headline: 'IP アドレスは、機器の住所です。',
        points: [
          'PC-A の下の 10.0.0.11 と、PC-B の下の 10.0.0.12 が **IP アドレス**です。',
          'パケットは手紙のように、この住所あてに届きます。',
          '2つの住所は、最初の3つの数（10.0.0）が同じです。',
          'これは**同じネットワーク**にいるという印です。同じネットワークなら、間に何もなくても直接届きます。',
        ],
        more: [
          '「最初の3つの数がネットワーク、最後の数が機器」という区切りを /24 と書きます。住所の後ろに付けて 10.0.0.11/24 のように書きます。いま、図の住所にも付けました。',
          '同じことを「マスク 255.255.255.0」とも書きます。あとのレッスンと修了テストでは、どちらも出てきます。',
        ],
      },
    },
  },
  {
    id: 'add-a-switch',
    topology: topology(
      [
        host('pc-a', 'PC-A', '10.0.0.11', 'aa:00:00:00:00:01', 150, 200),
        switchNode('sw', 'Switch', 420, 200, 2),
        host('pc-b', 'PC-B', '10.0.0.12', 'aa:00:00:00:00:02', 690, 200),
      ],
      [
        { id: 'e1', source: 'pc-a', target: 'sw', type: 'smoothstep' },
        { id: 'e2', source: 'sw', target: 'pc-b', type: 'smoothstep' },
      ],
    ),
    from: 'pc-a',
    to: 'pc-b',
    expect: 'deliver',
    copy: {
      en: {
        title: 'Put a switch in the middle',
        goal: 'One cable joins only two machines. To join more, a switch goes in the middle. Here it joins the same two machines first.',
        task: 'Send the same packet again, now through the switch.',
        headline: 'Through a switch, it arrives just the same.',
        points: [
          'The packet went PC-A → Switch → PC-B: it was passed along twice.',
          'A switch passes the packet on inside one network, so it is not counted as a **hop**. A hop is one router crossed, and there is no router here yet.',
          'A switch passes the packet on without changing what is written in it.',
          'So as far as PC-A and PC-B are concerned, nothing changed.',
        ],
        more: [
          '"Without changing" means the sender’s and the destination’s IP addresses, written in the packet, stay exactly as PC-A wrote them.',
          'A switch has several sockets for cables. The next step plugs a third machine into one.',
        ],
      },
      ja: {
        title: 'スイッチを挟む',
        goal: 'ケーブル1本でつなげるのは2台までです。もっと増やせるように、真ん中にスイッチを置きます。まずは同じ2台をつないでみます。',
        task: '同じようにパケットを送ってみましょう。今度はスイッチを通ります。',
        headline: 'スイッチを通っても、同じように届きます。',
        points: [
          'パケットは PC-A → スイッチ → PC-B と、2回渡されました。',
          'スイッチは 1 つのネットワークの中で渡すだけなので、「**ホップ**」には数えません。ホップは、ルータを 1 台越えることです。ここにはまだルータがありません。',
          'スイッチは、中身を書き換えずに次へ渡すだけです。',
          'だから PC-A と PC-B から見れば、何も変わりません。',
        ],
        more: [
          '「書き換えない」とは、パケットに書かれた送り主と宛先の IP アドレスが、PC-A が書いたままだという意味です。',
          'スイッチにはケーブルの差し込み口がいくつもあります。次のステップで3台目をつなぎます。',
        ],
      },
    },
  },
  {
    id: 'three-machines',
    topology: topology(
      [
        host('pc-a', 'PC-A', '10.0.0.11', 'aa:00:00:00:00:01', 150, 120),
        switchNode('sw', 'Switch', 420, 200, 3),
        host('pc-b', 'PC-B', '10.0.0.12', 'aa:00:00:00:00:02', 690, 120),
        host('pc-c', 'PC-C', '10.0.0.13', 'aa:00:00:00:00:03', 690, 300),
      ],
      [
        // Each cable names the switch port it plugs into, so the MAC table
        // under the switch can say which port it learned (REQ-587).
        { id: 'e1', source: 'pc-a', target: 'sw', targetHandle: 'p0', type: 'smoothstep' },
        { id: 'e2', source: 'sw', sourceHandle: 'p1', target: 'pc-b', type: 'smoothstep' },
        { id: 'e3', source: 'sw', sourceHandle: 'p2', target: 'pc-c', type: 'smoothstep' },
      ],
    ),
    from: 'pc-a',
    to: 'pc-b',
    expect: 'deliver',
    // The step is where "MAC address" is first said, so each PC shows its own.
    notes: [
      { nodeId: 'pc-a', place: 'below', text: 'MAC aa:00:00:00:00:01' },
      { nodeId: 'pc-b', place: 'below', text: 'MAC aa:00:00:00:00:02' },
      { nodeId: 'pc-c', place: 'below', text: 'MAC aa:00:00:00:00:03' },
    ],
    macTable: { switchId: 'sw' },
    predict: {
      question: { en: 'Will the packet reach PC-C too?', ja: 'パケットは PC-C にも届く？' },
      choices: [
        { id: 'yes', label: { en: 'Yes, PC-C too', ja: 'PC-C にも届く' } },
        { id: 'no', label: { en: 'No, PC-B only', ja: 'PC-B にだけ届く' } },
      ],
      judge: { kind: 'reaches', nodeId: 'pc-c' },
    },
    copy: {
      en: {
        title: 'A third machine',
        goal: 'Now three machines share one switch, and only one of them is the destination.',
        task: 'Send from PC-A to PC-B, and watch where the packet goes and what the switch writes in its table.',
        headline: 'Once a switch knows where a machine is, it sends to that one only.',
        points: [
          'The packet reached only PC-B. On the first send PC-A’s question went first: PC-C got a copy of a question and threw it away as not for it (“Not for me”), and the answer comes back before the packet goes.',
          'Besides its IP address, every machine has a second number of its own, its **MAC address**: the line starting "MAC" under each PC.',
          'This switch had just started, so it sent the question out of every port, and PC-B’s answer taught it the way. Its MAC table on the picture shows what it learned.',
        ],
        more: [
          'The three lines leaving the switch end in its three sockets for cables, called **ports**: port 1 leads to PC-A, port 2 to PC-B, port 3 to PC-C.',
          'On the cable, a packet travels inside an envelope with the MAC addresses written on it. That envelope is called a **frame**.',
          'The switch learns as it goes: each time a frame comes in, it notes the sender’s MAC address against the port the frame came in on. Those pairs are its MAC table.',
          'If you send again, PC-A remembers the reply and does not ask, so no question is drawn, and the switch sends down the one cable to PC-B.',
          'That question is called ARP. The ARP lesson lets you go through it one step at a time.',
        ],
        again:
          'This time: no question, and no copy to PC-C. PC-A remembered PC-B’s MAC address, and the switch already knew PC-B is on port 2.',
      },
      ja: {
        title: '3台目をつなぐ',
        goal: '3台が1台のスイッチにつながっています。宛先はそのうち1台だけです。',
        task: 'PC-A から PC-B へ送って、どこを通るか、スイッチが表に何を書くか見てみましょう。',
        headline: 'スイッチは場所を覚えると、宛先の1台にだけ流します。',
        points: [
          'パケットは PC-B にだけ届きます。1回目はその前に PC-A の問い合わせが流れ、PC-C に写しが届いて「自分宛てではないので捨てます」。',
          '機器には IP アドレスのほかに、もう1つ「**MAC アドレス**」という番号があります。図の各 PC の下の「MAC」の行です。',
          '動き始めたばかりのスイッチは、問い合わせを全部の差し込み口（ポート）に流し、PC-B の返事で道を覚えました。図の MAC テーブルがそれです。',
        ],
        more: [
          'スイッチから出ている3本の線の付け根が、ケーブルの**差し込み口（ポート）**です。ポート1は PC-A、ポート2は PC-B、ポート3は PC-C につながっています。',
          'ケーブルの上では、パケットは MAC アドレスを書いた封筒に入って運ばれます。この封筒を「**フレーム**」と呼びます。',
          'スイッチは、フレームを受け取るたびに「送り主の MAC アドレス」と「入ってきた差し込み口」を組にして覚えていきます。この組の一覧が MAC テーブルです。',
          'もう一度送ると、PC-A は答えを覚えているので尋ねず、問い合わせは描かれません。スイッチも PC-B につながる1本にだけ流します。',
          'この問い合わせを ARP と呼びます。ARP のレッスンでは、これを1ステップずつ見られます。',
        ],
        again:
          '今回は問い合わせなし・PC-C に写しなし。PC-A は PC-B の MAC アドレスを覚えていて、スイッチも PC-B がポート2の先にいると知っていました。',
      },
    },
  },
  {
    id: 'another-network',
    topology: topology(
      [
        host('pc-a', 'PC-A', '10.0.0.11', 'aa:00:00:00:00:01', 120, 200),
        switchNode('sw-left', 'Switch-1', 340, 200, 2),
        switchNode('sw-right', 'Switch-2', 620, 200, 2),
        host('pc-d', 'PC-D', '192.168.1.11', 'aa:00:00:00:00:04', 840, 200),
      ],
      [
        // Each cable names the switch port it plugs into, so the simulator
        // knows PC-A's network and finds nobody there to hand the packet to:
        // PC-A sends nothing, which is what the text says (REQ-460).
        { id: 'e1', source: 'pc-a', target: 'sw-left', targetHandle: 'p0', type: 'smoothstep' },
        // Nothing joins the two switches. That gap is the step.
        { id: 'e2', source: 'sw-right', sourceHandle: 'p1', target: 'pc-d', type: 'smoothstep' },
      ],
    ),
    from: 'pc-a',
    to: 'pc-d',
    expect: 'drop',
    // Asked, not announced: a learner who is told it fails has nothing to find out (REQ-586).
    predict: {
      question: {
        en: 'Does it reach PC-D? If it stops, where?',
        ja: 'PC-D に届く？止まるならどこ？',
      },
      choices: [
        { id: 'pc-a', label: { en: 'Stops at PC-A', ja: 'PC-A で止まる' } },
        { id: 'sw-left', label: { en: 'Stops at Switch-1', ja: 'スイッチ1 で止まる' } },
        { id: 'sw-right', label: { en: 'Stops at Switch-2', ja: 'スイッチ2 で止まる' } },
        { id: 'pc-d', label: { en: 'Reaches PC-D', ja: 'PC-D に届く' } },
      ],
      judge: { kind: 'ends-at' },
    },
    copy: {
      en: {
        title: 'Two networks, not joined',
        goal: 'PC-A is on the 10.0.0 network, PC-D is on the 192.168.1 network, and nothing connects the two switches.',
        task: 'Send a packet to PC-D. First predict how far it gets, then watch where it ends.',
        headline: 'Across two networks, switches alone cannot deliver.',
        points: [
          'PC-A’s address starts 10.0.0 and PC-D’s starts 192.168.1. The first three numbers differ, so these are different networks.',
          'PC-A compares the two addresses and sees that the destination is outside its own network.',
          'A packet for outside has to be handed to a device that joins one network to another. There is no such device here, so PC-A does not send it at all.',
          'A switch passes packets along inside one network. Two switches side by side do not join two networks.',
        ],
        more: [
          'The red note on the picture marks where the packet ended: at PC-A itself. A packet that cannot be delivered is thrown away; later lessons call this a **drop**.',
          'Nothing left PC-A, so Switch-1 never saw the packet. The cause is that nothing here leads out of the 10.0.0 network.',
          'This failure is why the next step adds a new kind of device: a way out.',
        ],
      },
      ja: {
        title: '2つのネットワーク、つながっていない',
        goal: 'PC-A は 10.0.0 のネットワーク、PC-D は 192.168.1 のネットワークにいます。2台のスイッチの間は何もつながっていません。',
        task: 'PC-D へ送ってみましょう。先にどこまで行くか予想してから、パケットがどこで終わるか見てみましょう。',
        headline: 'ネットワークが違うと、スイッチだけでは届きません。',
        points: [
          'PC-A の住所は 10.0.0 で、PC-D の住所は 192.168.1 で始まります。最初の3つの数が違うので、別のネットワークです。',
          'PC-A は2つの住所を見比べて、宛先が自分のネットワークの外だと分かります。',
          '外あてのパケットは、ネットワークどうしをつなぐ機器に渡します。ここにはその機器がないので、PC-A は送り出しません。',
          'スイッチは、同じネットワークの中で渡す機器です。2台並べても、2つのネットワークはつながりません。',
        ],
        more: [
          '図の赤い印は、パケットが終わった場所、つまり PC-A 自身を示します。届けられないパケットは捨てられます。あとのレッスンでは、これを「**ドロップ**」と呼びます。',
          'PC-A から何も出ていないので、スイッチ1 はこのパケットを見ていません。原因は、10.0.0 のネットワークから外へ出る道が、ここにないことです。',
          'この失敗があるので、次のステップで新しい種類の機器を足します。それが「外への出口」になります。',
        ],
      },
    },
  },
  {
    id: 'add-a-router',
    topology: topology(
      [
        host('pc-a', 'PC-A', '10.0.0.11', 'aa:00:00:00:00:01', 100, 200),
        switchNode('sw-left', 'Switch-1', 300, 200, 2),
        ROUTER,
        switchNode('sw-right', 'Switch-2', 660, 200, 2),
        host('pc-d', 'PC-D', '192.168.1.11', 'aa:00:00:00:00:04', 860, 200),
      ],
      [
        { id: 'e1', source: 'pc-a', target: 'sw-left', type: 'smoothstep' },
        { id: 'e2', source: 'sw-left', target: 'router', type: 'smoothstep' },
        { id: 'e3', source: 'router', target: 'sw-right', type: 'smoothstep' },
        { id: 'e4', source: 'sw-right', target: 'pc-d', type: 'smoothstep' },
      ],
    ),
    from: 'pc-a',
    to: 'pc-d',
    expect: 'deliver',
    notes: ROUTER_NOTES,
    copy: {
      en: {
        title: 'A router fills the gap',
        goal: 'The same two networks, with a router between them. It has two addresses, one on each side.',
        task: 'Send to PC-D again, now that something joins the two sides.',
        headline: 'A router joins one network to another.',
        points: [
          'PC-A sees that the destination, 192.168.1.11, is outside its own network (10.0.0), so it hands the packet to the router.',
          'That way out is called the **default gateway**. Here it is 10.0.0.1, the address on the router’s left.',
          'The router has an address on each network: 10.0.0.1 on its left, 192.168.1.1 on its right.',
          'So it can take a packet off one network and put it onto the other. A switch cannot do that.',
        ],
        more: [
          'A PC’s network settings have a box named "default gateway". This address (here 10.0.0.1) is what goes in it.',
          'The packet went PC-A → Switch-1 → Router → Switch-2 → PC-D. It crossed one router: 1 hop. The switches are not counted.',
        ],
      },
      ja: {
        title: 'ルータが間を埋める',
        goal: 'さきほどと同じ2つのネットワークの間に、ルータを1台置きました。ルータは左右に1つずつ、アドレスを2つ持っています。',
        task: 'もう一度 PC-D へ送ってみましょう。今度は両側をつなぐものがあります。',
        headline: 'ルータは、ネットワークどうしをつなぎます。',
        points: [
          'PC-A は、宛先 192.168.1.11 が自分のネットワーク（10.0.0）の外だと分かるので、パケットをルータに渡します。',
          'この「外への出口」を「**デフォルトゲートウェイ**」と呼びます。ここでは、ルータの左側の 10.0.0.1 です。',
          'ルータは左に 10.0.0.1、右に 192.168.1.1 と、両方のネットワークに住所を持っています。',
          'だから、片方で受け取ったパケットをもう片方へ渡せます。これはスイッチにはできない仕事です。',
        ],
        more: [
          'PC のネットワーク設定には「デフォルト ゲートウェイ」という欄があります。そこに書くのが、このアドレス（ここでは 10.0.0.1）です。',
          'パケットは PC-A → スイッチ1 → ルータ → スイッチ2 → PC-D と通りました。越えたルータは 1 台なので、1 ホップです。スイッチは数えません。',
        ],
      },
    },
  },
  {
    id: 'how-it-decides',
    topology: topology(
      [
        host('pc-a', 'PC-A', '10.0.0.11', 'aa:00:00:00:00:01', 100, 200),
        switchNode('sw-left', 'Switch-1', 300, 200, 2),
        ROUTER,
        switchNode('sw-right', 'Switch-2', 660, 200, 2),
        host('pc-d', 'PC-D', '192.168.1.11', 'aa:00:00:00:00:04', 860, 200),
      ],
      [
        { id: 'e1', source: 'pc-a', target: 'sw-left', type: 'smoothstep' },
        { id: 'e2', source: 'sw-left', target: 'router', type: 'smoothstep' },
        { id: 'e3', source: 'router', target: 'sw-right', type: 'smoothstep' },
        { id: 'e4', source: 'sw-right', target: 'pc-d', type: 'smoothstep' },
      ],
    ),
    from: 'pc-a',
    to: 'pc-d',
    sends: [
      { from: 'pc-a', to: 'pc-d' },
      { from: 'pc-d', to: 'pc-a' },
    ],
    expect: 'deliver',
    notes: ROUTER_NOTES,
    copy: {
      en: {
        title: 'How the router decides',
        goal: 'A router does not guess. It reads a table, called its routing table.',
        task: 'Pick which way to send. Before sending, predict which row of the routing table just below the router will use. Then try the other way.',
        headline: 'A router looks up its routing table to decide.',
        points: [
          'Each row of the **routing table** is a rule: "for destinations in this range, send it this way".',
          '192.168.1.0/24 is a way of writing a range: every address that starts 192.168.1.',
          'For PC-D (192.168.1.11) the router uses the 192.168.1.0/24 row and sends out of its right side. For PC-A (10.0.0.11) it uses the 10.0.0.0/24 row and sends out of its left.',
          '"Direct" is short for directly connected: the router itself is on that network.',
          'That is the whole idea. More networks only mean more rows.',
        ],
        more: [
          '/24 means the first three numbers name the network. It is the same split as in step 1.',
          'A real routing table has two more columns, now shown in the table above. AF is the kind of address (v4 or v6). AD is the administrative distance. A router can learn the way to the same place from two sources, such as a setting typed in by hand and a neighbouring router. When that happens, the row with the smaller AD is used.',
        ],
      },
      ja: {
        title: 'ルータはどう決めているか',
        goal: 'ルータは当てずっぽうで送っているわけではありません。「経路表」という表を見て決めています。',
        task: '送る向きを選びましょう。送る前に、すぐ下の経路表のどの行をルータが使うか予想します。そのあと、反対の向きも試してみましょう。',
        headline: 'ルータは、経路表を見て送り先を決めます。',
        points: [
          '**経路表**の1行は、「この範囲の宛先なら、こちらへ送る」という決まりです。',
          '192.168.1.0/24 は範囲の書き方で、「192.168.1 で始まるアドレス全部」という意味です。',
          'PC-D（192.168.1.11）宛ては 192.168.1.0/24 の行で右へ、PC-A（10.0.0.11）宛ては 10.0.0.0/24 の行で左へ送ります。',
          '「直結」は、ルータ自身がそのネットワークにつながっているという意味です。',
          '仕組みはこれだけです。ネットワークが増えると、行が増えていきます。',
        ],
        more: [
          '/24 は「最初の3つの数がネットワーク」という区切りです。ステップ1の「もう少し詳しく」と同じものです。',
          '本物の経路表には、あと2つ列があります。上の表にも出しました。AF はアドレスの種類（v4 か v6）です。AD は管理距離です。ルータは、同じ場所への行き方を2つの情報源から知ることがあります（たとえば、人が手で書いた設定と、隣のルータからの知らせ）。そのときは、AD が小さいほうの行が使われます。',
        ],
      },
    },
  },
];

/**
 * The id a finished course step is recorded under in learner progress. The
 * gallery's learning map reads the same ids, so the course counts there.
 */
export function courseProgressId(stepId: string): string {
  return `course:${stepId}`;
}
