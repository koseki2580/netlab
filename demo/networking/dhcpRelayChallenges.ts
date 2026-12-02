/**
 * Challenges for the DHCP relay lesson (REQ-449): goals reached with the
 * lesson's own controls (the configuration tabs and the switch-port tabs),
 * each checked by the relay model.
 */
import type { Challenge } from '../components/LessonChallenges';
import { POOLS, relay, scenario, subnetOf, type RelayResult, type ScenarioId } from './dhcpRelay';

/** The lesson's controls after the reveal. */
export interface DhcpRelayChallengeState {
  /** The configuration shown in the hop-by-hop card. */
  readonly shown: ScenarioId;
  /** The PC's switch port in the option 82 card. */
  readonly port: string;
}

/** Settings that reach each challenge, used to explain one that is not set now. */
const REACHING = {
  silent: { shown: 'no-pool', port: 'Gi1/0/5' },
  helper: { shown: 'vlan10-only', port: 'Gi1/0/5' },
  port: { shown: 'working', port: 'Gi1/0/7' },
} as const satisfies Record<string, DhcpRelayChallengeState>;

function shownResult(state: DhcpRelayChallengeState): RelayResult {
  const picked = scenario(state.shown);
  return relay(picked.network, picked.clientVlan);
}

function portResult(state: DhcpRelayChallengeState): RelayResult {
  const working = scenario('working');
  return relay(working.network, working.clientVlan, { circuitId: state.port });
}

/** The DISCOVER got to the server, and still no OFFER came back. */
function serverSilent(state: DhcpRelayChallengeState): boolean {
  const result = shownResult(state);
  return result.outcome !== 'offered' && result.packets.some((p) => p.leg === 'relay-to-server');
}

/** R1 relays on some interface, but not on the one the PC's broadcast arrived on. */
function helperElsewhere(state: DhcpRelayChallengeState): boolean {
  const picked = scenario(state.shown);
  return (
    picked.network.interfaces.some((i) => i.helper !== null) &&
    shownResult(state).outcome === 'no-helper'
  );
}

function pickedByPort(state: DhcpRelayChallengeState): boolean {
  return portResult(state).selectedBy === 'circuit-id';
}

export function dhcpRelayChallenges(state: DhcpRelayChallengeState): Challenge[] {
  const silent = serverSilent(state) ? state : REACHING.silent;
  const silentGiaddr = shownResult(silent).packets[1]!.giaddr;
  const pools = POOLS.map((pool) => `${pool.subnet}/24`).join(', ');

  const helper = helperElsewhere(state) ? state : REACHING.helper;
  const helperScenario = scenario(helper.shown);
  const relaying = helperScenario.network.interfaces
    .filter((i) => i.helper !== null)
    .map((i) => i.name)
    .join(', ');

  const port = pickedByPort(state) ? state : REACHING.port;
  const byPort = portResult(port);
  const byPortGiaddr = byPort.packets[1]!.giaddr;

  return [
    {
      id: 'silent-server',
      goal: {
        en: 'Pick a configuration in which the DISCOVER does reach the server, yet no OFFER comes back.',
        ja: 'DISCOVER はサーバーまで届くのに、OFFER が返ってこない設定を選んでください。',
      },
      hint: {
        en: 'Once the request arrives, what does the server read to choose a pool, and what if no pool fits?',
        ja: '要求が届いたあと、サーバーはプールを選ぶのに何を読むでしょうか？ 合うプールがなければどうなるでしょうか？',
      },
      reached: serverSilent(state),
      // RFC 2131 §4.3.1: a relayed request is served from the subnet giaddr names.
      why: {
        en: `R1 relayed the DISCOVER with giaddr ${silentGiaddr}, so the server looked for a pool in ${subnetOf(silentGiaddr)}/24. Its pools are ${pools}: none matches, so it sends nothing. The relay worked; the server simply has no address to give that subnet.`,
        ja: `R1 は giaddr ${silentGiaddr} を付けて DISCOVER を中継したので、サーバーは ${subnetOf(silentGiaddr)}/24 のプールを探しました。プールは ${pools} で、合うものがないので何も送りません。リレーは働いていて、サーバーにそのサブネット用のアドレスがないだけです。`,
      },
    },
    {
      id: 'helper-elsewhere',
      goal: {
        en: 'Pick a configuration in which R1 is a DHCP relay, yet the VLAN 20 PC’s DISCOVER still ends at R1.',
        ja: 'R1 が DHCP リレーとして設定されているのに、VLAN 20 の PC の DISCOVER が R1 で止まってしまう設定を選んでください。',
      },
      hint: {
        en: 'A helper address is configured somewhere specific. Where does the PC’s broadcast arrive?',
        ja: 'helper address はどこか特定の場所に設定します。PC のブロードキャストはどこに届くでしょうか？',
      },
      reached: helperElsewhere(state),
      // RFC 1542 §4: the relay agent is the interface that hears the client's broadcast.
      why: {
        en: `R1 relays only on ${relaying}. The broadcast from the PC arrives on Vlan${helperScenario.clientVlan}, which has no ip helper-address, so R1 drops it like any broadcast. A helper address works per interface: it must be on the interface that hears the client.`,
        ja: `R1 がリレーするのは ${relaying} だけです。PC のブロードキャストは Vlan${helperScenario.clientVlan} に届き、そこには ip helper-address がないので、R1 はほかのブロードキャストと同じく捨てます。helper address はインターフェースごとの設定で、クライアントの声が届くインターフェースに必要です。`,
      },
    },
    {
      id: 'reserved-by-port',
      goal: {
        en: 'Get the VLAN 20 PC an address chosen by the switch port it is plugged into, not just by its subnet.',
        ja: 'VLAN 20 の PC に、サブネットだけでなく、つながっているスイッチのポートで選ばれたアドレスが渡るようにしてください。',
      },
      hint: {
        en: 'giaddr only names the subnet. What else can the relay add, and does the server keep anything for it?',
        ja: 'giaddr でわかるのはサブネットだけです。リレーはほかに何を付けられ、サーバーはそれに何かを確保しているでしょうか？',
      },
      reached: pickedByPort(state),
      // RFC 3046 §2.0, §2.1.1: option 82's circuit ID names the port the request came in on.
      why: {
        en: `The relay added option 82 with circuit ID ${port.port}. giaddr ${byPortGiaddr} still picks the pool ${byPort.pool}/24, and inside it the server has ${byPort.offered} reserved for that port, so it offers ${byPort.offered} instead of the pool’s first address. Any device plugged into ${port.port} gets the same address.`,
        ja: `リレーは circuit ID ${port.port} のオプション 82 を付けました。プール ${byPort.pool}/24 を選ぶのは今も giaddr ${byPortGiaddr} ですが、その中でサーバーはこのポート用に ${byPort.offered} を確保しているので、プールの先頭ではなく ${byPort.offered} を提示します。${port.port} につないだ機器は、どれでも同じアドレスになります。`,
      },
    },
  ];
}
