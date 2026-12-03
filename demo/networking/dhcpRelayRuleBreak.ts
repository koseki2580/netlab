/**
 * "What if a rule broke?" for the DHCP relay lesson (REQ-451): the relay
 * writes its own address on the client's VLAN into giaddr (RFC 2131 §4.1,
 * RFC 1542 §4.1.1). With giaddr left 0.0.0.0 the server, by RFC 2131 §4.3.1,
 * picks the pool for the subnet it received the request on, its own, where it
 * has none, so the client is offered nothing.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { relay, scenario, type RelayResult } from './dhcpRelay';

export interface RuleBreakSpec {
  readonly id: string;
  readonly rule: Bilingual;
  readonly question: Bilingual;
  readonly options: readonly { readonly id: string; readonly label: Bilingual }[];
  readonly answer: string;
  readonly withRule: Bilingual;
  readonly withoutRule: Bilingual;
  readonly protects: Bilingual;
}

/** The lesson's asked case: the VLAN 20 client in the working design. */
export function giaddrResult(writeGiaddr: boolean): RelayResult {
  const { network, clientVlan } = scenario('working');
  return relay(network, clientVlan, { writeGiaddr });
}

export function dhcpRelayRuleBreak(): RuleBreakSpec {
  const on = giaddrResult(true);
  const off = giaddrResult(false);
  const { network, clientVlan } = scenario('working');
  const answer =
    off.outcome === 'offered'
      ? off.offered === on.offered
        ? 'same'
        : 'wrong-pool'
      : off.packets.some((p) => p.leg === 'relay-to-server')
        ? 'no-offer'
        : 'not-relayed';
  const pools = network.pools.length;
  return {
    id: 'dhcp-relay-giaddr',
    rule: {
      en: 'A relay writes its own address on the VLAN the request came in on into giaddr before it unicasts the request to the server (RFC 2131 §4.1, RFC 1542 §4.1.1).',
      ja: 'リレーは、要求をサーバーへユニキャストする前に、要求が入ってきた VLAN での自分のアドレスを giaddr に書き込みます（RFC 2131 §4.1、RFC 1542 §4.1.1）。',
    },
    question: {
      en: `A PC on VLAN ${clientVlan} broadcasts a DISCOVER, and the router still relays it to the server ${network.server}, but leaves giaddr as 0.0.0.0. What does the PC get?`,
      ja: `VLAN ${clientVlan} の PC が DISCOVER をブロードキャストし、ルータはそれをサーバー ${network.server} へリレーしますが、giaddr は 0.0.0.0 のままにします。PC は何を受け取るでしょう？`,
    },
    options: [
      {
        id: 'same',
        label: {
          en: 'The same address as before: the server can tell the VLAN from the packet’s source address.',
          ja: '前と同じアドレス。サーバーはパケットの送信元アドレスから VLAN を判断できる。',
        },
      },
      {
        id: 'wrong-pool',
        label: {
          en: 'An address from another VLAN’s pool, so it cannot reach its gateway.',
          ja: '別の VLAN のプールのアドレス。そのためゲートウェイに届かない。',
        },
      },
      {
        id: 'no-offer',
        label: {
          en: 'No address: the server looks for a pool for its own subnet, finds none, and stays silent.',
          ja: 'アドレスはもらえない。サーバーは自分のサブネットのプールを探し、見つからないので何も返さない。',
        },
      },
      {
        id: 'not-relayed',
        label: {
          en: 'No address: the router drops a request it cannot fill in, so it never reaches the server.',
          ja: 'アドレスはもらえない。埋められない要求はルータが捨てるので、サーバーまで届かない。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With giaddr ${on.packets[1]!.giaddr}, the server finds the pool for ${on.pool}/24 among its ${pools} pools and offers ${on.offered}; the OFFER goes back to the relay at that same address.`,
      ja: `giaddr が ${on.packets[1]!.giaddr} なら、サーバーは ${pools} つのプールから ${on.pool}/24 のプールを見つけて ${on.offered} を提示し、OFFER は同じそのアドレスのリレーへ戻ります。`,
    },
    withoutRule: {
      en: `With giaddr 0.0.0.0, the DISCOVER still reaches the server (${off.packets.length} packets in all), but the server treats it as from its own subnet, ${network.server.split('.').slice(0, 3).join('.')}.0/24, has no pool there, and does not answer. The PC is offered nothing and keeps retrying.`,
      ja: `giaddr が 0.0.0.0 だと、DISCOVER はサーバーまで届きます（パケットは全部で ${off.packets.length} つ）が、サーバーはそれを自分のサブネット ${network.server.split('.').slice(0, 3).join('.')}.0/24 からの要求として扱い、そこにプールがないので答えません。PC には何も提示されず、送り直し続けます。`,
    },
    protects: {
      en: `giaddr does two jobs no other field does: it names the client’s subnet, so one server can hold ${pools} pools for ${pools} VLANs and pick the right one, and it tells the server where to send the reply, since the client has no address yet. The packet’s source, ${network.upstream}, names the router’s side towards the server, not the client’s VLAN.`,
      ja: `giaddr は、ほかのフィールドではできない 2 つの役目を持っています。クライアントのサブネットを示すので、1 台のサーバーが ${pools} つの VLAN 用に ${pools} つのプールを持ち、正しいものを選べます。また、クライアントにはまだアドレスがないので、応答の送り先をサーバーに伝えます。パケットの送信元 ${network.upstream} が示すのは、ルータのサーバー側のインターフェースで、クライアントの VLAN ではありません。`,
    },
  };
}
