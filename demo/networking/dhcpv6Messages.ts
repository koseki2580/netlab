/**
 * The messages a host exchanges as it connects (REQ-644): Neighbor Discovery
 * first (RFC 4861), then DHCPv6 when the RA's flags point to it (RFC 8415).
 */
import { applyRouterAdvertisement, buildRouterAdvertisement } from '../../src/simulation/icmpv6';
import type { Bilingual } from '../components/LessonChallenges';
import type { PredictQuestion } from './PredictAndSend';
import { HOST_MAC, RA_PREFIX, resolveSlaacMode, type SlaacFlags } from './dhcpv6SlaacChallenges';
import { prefixAutonomous } from './dhcpv6SlaacRuleBreak';

export interface ConnectMessage {
  readonly name: string;
  readonly from: 'host' | 'router';
  readonly to: string;
  readonly says: Bilingual;
}

const ALL_ROUTERS = 'ff02::2';
const ALL_NODES = 'ff02::1';
/** All_DHCP_Relay_Agents_and_Servers (RFC 8415 §7.1). */
const ALL_DHCP = 'ff02::1:2';
/** The host's own link-local address, which it has before any of this. */
export const HOST_LINK_LOCAL =
  applyRouterAdvertisement(
    buildRouterAdvertisement({ prefix: 'fe80::/64', managed: false, otherConfig: false }),
    HOST_MAC,
  ).slaacAddress ?? '';

const bit = (on: boolean) => (on ? 1 : 0);

export function connectMessages(flags: SlaacFlags): ConnectMessage[] {
  const { address, dns } = resolveSlaacMode(flags);
  const discovery: ConnectMessage[] = [
    {
      name: 'Router Solicitation',
      from: 'host',
      to: ALL_ROUTERS,
      says: { en: 'Is there a router here?', ja: 'ルータはいますか？' },
    },
    {
      name: 'Router Advertisement',
      from: 'router',
      to: ALL_NODES,
      says: {
        en: `M=${bit(flags === 'managed')} O=${bit(flags === 'other')}, prefix ${RA_PREFIX} A=${bit(prefixAutonomous(flags))}`,
        ja: `M=${bit(flags === 'managed')} O=${bit(flags === 'other')}、プレフィックス ${RA_PREFIX} A=${bit(prefixAutonomous(flags))}`,
      },
    },
  ];
  if (flags === 'managed') {
    return [
      ...discovery,
      {
        name: 'Solicit',
        from: 'host',
        to: ALL_DHCP,
        says: {
          en: 'Is there a DHCPv6 server? I need an address.',
          ja: 'DHCPv6 サーバーはいますか？ アドレスが必要です。',
        },
      },
      {
        name: 'Advertise',
        from: 'router',
        to: HOST_LINK_LOCAL,
        says: { en: `I can give you ${address}`, ja: `${address} を渡せます` },
      },
      {
        name: 'Request',
        from: 'host',
        to: ALL_DHCP,
        says: { en: `I take ${address}`, ja: `${address} をください` },
      },
      {
        name: 'Reply',
        from: 'router',
        to: HOST_LINK_LOCAL,
        says: {
          en: `${address} is yours for the lease; DNS server ${dns}`,
          ja: `リース期間中 ${address} を使えます。DNS サーバーは ${dns}`,
        },
      },
    ];
  }
  if (flags === 'other') {
    return [
      ...discovery,
      {
        name: 'Information-request',
        from: 'host',
        to: ALL_DHCP,
        says: {
          en: 'I have an address. What are the other settings?',
          ja: 'アドレスはあります。ほかの設定を教えてください。',
        },
      },
      {
        name: 'Reply',
        from: 'router',
        to: HOST_LINK_LOCAL,
        says: { en: `DNS server ${dns}`, ja: `DNS サーバーは ${dns}` },
      },
    ];
  }
  return discovery;
}

export function dhcpv6Questions(flags: SlaacFlags, connected: boolean): PredictQuestion[] {
  const { mode, dns } = resolveSlaacMode(flags);
  return [
    {
      id: 'address',
      question: {
        en: 'Where does the host get its global address?',
        ja: 'ホストのグローバルアドレスはどこから来る？',
      },
      options: [
        {
          id: 'self',
          label: {
            en: 'It makes the address itself from the prefix',
            ja: 'プレフィックスから自分で作る',
          },
        },
        {
          id: 'dhcp',
          label: { en: 'The DHCPv6 server gives it one', ja: 'DHCPv6 サーバーからもらう' },
        },
      ],
      answer: connected ? (mode === 'dhcpv6-address' ? 'dhcp' : 'self') : undefined,
    },
    {
      id: 'dns',
      question: {
        en: 'And its DNS server? (This router’s advertisement does not carry one.)',
        ja: 'DNS サーバーのアドレスは？（このルータの広告には書かれていません）',
      },
      options: [
        { id: 'dhcp', label: { en: 'From DHCPv6', ja: 'DHCPv6 からもらう' } },
        { id: 'none', label: { en: 'From nowhere: it has none', ja: 'どこからも来ない。なし' } },
      ],
      answer: connected ? (dns === 'none' ? 'none' : 'dhcp') : undefined,
    },
  ];
}

export function dhcpv6Why(flags: SlaacFlags): Bilingual {
  const { address, dns } = resolveSlaacMode(flags);
  if (flags === 'managed') {
    return {
      en: `M=1 says addresses come from DHCPv6, so the host asked the server, which leased it ${address} and gave DNS server ${dns} in the same Reply (with M=1 the O flag adds nothing). A=0 on the prefix tells hosts not to make an address from it. The server now keeps a record of who has ${address}.`,
      ja: `M=1 は「アドレスは DHCPv6 から」という意味です。ホストはサーバーに尋ね、${address} を借りて、同じ Reply で DNS サーバー ${dns} も受け取りました（M=1 なら O フラグに追加の意味はありません）。プレフィックスの A=0 は、そこからアドレスを作らないようにという指示です。サーバーは ${address} をだれに渡したかを記録しています。`,
    };
  }
  const made: Bilingual = {
    en: `A=1 lets the host make its own address: the prefix ${RA_PREFIX} plus 64 bits of its own choice, here from its MAC ${HOST_MAC} (EUI-64), giving ${address}. No server knows about it.`,
    ja: `A=1 なので、ホストは自分でアドレスを作れます。プレフィックス ${RA_PREFIX} に、自分で決めた 64 ビットを続けます。ここでは MAC ${HOST_MAC} から作り（EUI-64）、${address} になりました。どのサーバーもこのアドレスを知りません。`,
  };
  return flags === 'other'
    ? {
        en: `${made.en} O=1 says other settings come from DHCPv6, so it asked only for those and got DNS server ${dns}.`,
        ja: `${made.ja}O=1 は「それ以外の設定は DHCPv6 から」という意味なので、それだけを尋ね、DNS サーバー ${dns} を受け取りました。`,
      }
    : {
        en: `${made.en} With O=0 too, nothing told it to use DHCPv6, so it has no DNS server: it can reach addresses but cannot look up names.`,
        ja: `${made.ja}O=0 でもあるので、DHCPv6 を使う理由がなく、DNS サーバーはありません。アドレスには届きますが、名前は引けません。`,
      };
}
