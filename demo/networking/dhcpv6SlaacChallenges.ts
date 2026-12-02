/**
 * The DHCPv6/SLAAC lesson's model and its challenges (REQ-449): what the host
 * ends up with for each pair of Router Advertisement M/O flags (RFC 4861
 * §4.2), and goals the learner reaches with the flag buttons.
 */
import type { Challenge } from '../components/LessonChallenges';
import {
  applyRouterAdvertisement,
  buildRouterAdvertisement,
  type RouterAdvertisementResult,
} from '../../src/simulation/icmpv6';
import { Dhcpv6Client } from '../../src/services/dhcpv6/Dhcpv6Client';
import { Dhcpv6Server } from '../../src/services/dhcpv6/Dhcpv6Server';

export type SlaacFlags = 'managed' | 'other' | 'slaac';

export const RA_PREFIX = '2001:db8:30::/64';
export const HOST_MAC = '02:00:00:00:00:0a';
const DNS_SERVER = '2001:db8::53';

export interface SlaacResolution {
  /** The host's global address, or 'unassigned'. */
  readonly address: string;
  /** The DNS servers learned, or 'none'. */
  readonly dns: string;
  readonly mode: RouterAdvertisementResult['mode'];
}

/** What the host configures from an RA with these flags (and DHCPv6 when they ask for it). */
export function resolveSlaacMode(flags: SlaacFlags): SlaacResolution {
  const ra = buildRouterAdvertisement({
    prefix: RA_PREFIX,
    managed: flags === 'managed',
    otherConfig: flags === 'other',
  });
  const raResult = applyRouterAdvertisement(ra, HOST_MAC);

  if (raResult.needsDhcpv6Address) {
    const server = new Dhcpv6Server({
      serverDuid: 'router-1',
      pool: { start: '2001:db8:30::100', end: '2001:db8:30::10f' },
      dnsServers: [DNS_SERVER],
    });
    const client = new Dhcpv6Client({ macAddress: HOST_MAC, seed: 30 });
    const reply = server.handle(client.handleAdvertise(server.handle(client.buildSolicit())));
    const lease = client.handleReply(reply);
    return { address: lease.address, dns: lease.dnsServers.join(', '), mode: raResult.mode };
  }

  return {
    address: raResult.slaacAddress ?? 'unassigned',
    dns: raResult.needsDhcpv6OtherConfig ? DNS_SERVER : 'none',
    mode: raResult.mode,
  };
}

/** The host built its address itself and still learned a DNS server. */
function dnsWithoutLease(flags: SlaacFlags): boolean {
  const r = resolveSlaacMode(flags);
  return r.mode !== 'dhcpv6-address' && r.address !== 'unassigned' && r.dns !== 'none';
}

/** The host has an address and never needed DHCPv6 for anything. */
function noDhcpv6(flags: SlaacFlags): boolean {
  const r = resolveSlaacMode(flags);
  return r.mode === 'slaac-only' && r.address !== 'unassigned';
}

export function dhcpv6SlaacChallenges(flags: SlaacFlags): Challenge[] {
  const dnsCase = resolveSlaacMode(dnsWithoutLease(flags) ? flags : 'other');
  const bareCase = resolveSlaacMode(noDhcpv6(flags) ? flags : 'slaac');
  return [
    {
      id: 'dns-without-lease',
      goal: {
        en: 'Give the host a DNS server while the router’s DHCPv6 server keeps no record of which host has which address.',
        ja: 'ホストに DNS サーバーを渡しつつ、ルータの DHCPv6 サーバーが「どのホストがどのアドレスか」を一切記録しないようにしてください。',
      },
      hint: {
        en: 'One flag says “get your address from DHCPv6”, the other says “get other settings from DHCPv6”. Which does a DNS server need?',
        ja: '一方のフラグは「アドレスを DHCPv6 からもらう」、もう一方は「それ以外の設定を DHCPv6 からもらう」です。DNS サーバーに必要なのはどちらでしょうか？',
      },
      reached: dnsWithoutLease(flags),
      // RFC 4861 §4.2 (M and O flags); RFC 8415 §6.1 (stateless DHCPv6: Information-request, no binding).
      why: {
        en: `With M=0 the host builds ${dnsCase.address} itself from the RA prefix ${RA_PREFIX} and its MAC ${HOST_MAC}. O=1 sends it to DHCPv6 only for other settings: an Information-request answered with DNS ${dnsCase.dns}. That exchange assigns no address, so the server keeps no binding per host (stateless DHCPv6).`,
        ja: `M=0 なので、ホストは RA のプレフィックス ${RA_PREFIX} と自分の MAC ${HOST_MAC} から ${dnsCase.address} を自分で作ります。O=1 なので DHCPv6 にはアドレス以外の設定だけを尋ね、Information-request への答えとして DNS ${dnsCase.dns} を受け取ります。このやり取りではアドレスを割り当てないので、サーバーはホストごとの記録（バインディング）を持ちません（ステートレス DHCPv6）。`,
      },
    },
    {
      id: 'no-dhcpv6',
      goal: {
        en: 'Get the host a global address without a single DHCPv6 message being sent.',
        ja: 'DHCPv6 のメッセージを 1 つも送らずに、ホストにグローバルアドレスを持たせてください。',
      },
      hint: {
        en: 'Where does the prefix come from, and where does the rest of the address come from?',
        ja: 'プレフィックスはどこから来て、アドレスの残りの部分はどこから来るでしょうか？',
      },
      reached: noDhcpv6(flags),
      // RFC 4862 §5.5.3 (SLAAC from a Prefix Information option); RFC 4291 Appendix A (EUI-64).
      why: {
        en: `M=0 and O=0: the host takes the /64 prefix from the RA and appends an interface ID made from its MAC ${HOST_MAC} (EUI-64: ff:fe in the middle, the 0x02 bit flipped), giving ${bareCase.address}. Nothing asks DHCPv6, so DNS is ${bareCase.dns === 'none' ? 'not learned' : bareCase.dns}; such networks put the DNS server in the RA itself (RDNSS, RFC 8106).`,
        ja: `M=0 かつ O=0 です。ホストは RA から /64 のプレフィックスを取り、MAC ${HOST_MAC} から作ったインタフェース ID（EUI-64：真ん中に ff:fe を入れ、0x02 のビットを反転）を付けて ${bareCase.address} にします。DHCPv6 には何も尋ねないので、DNS は${bareCase.dns === 'none' ? '得られません' : ` ${bareCase.dns} です`}。こうしたネットワークでは、DNS サーバーを RA 自体に載せます（RDNSS、RFC 8106）。`,
      },
    },
  ];
}
