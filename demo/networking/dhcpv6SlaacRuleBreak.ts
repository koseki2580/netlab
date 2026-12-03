/**
 * "What if a rule broke?" for the DHCPv6/SLAAC lesson (REQ-451): the RA's M
 * and O flags tell hosts that addresses, and other settings such as DNS, are
 * available from DHCPv6 (RFC 4861 §4.2). The flags are advice, not a MUST
 * (RFC 4862 leaves acting on them to the host), and most hosts follow them;
 * some (Android, for one) never run DHCPv6 for addresses. The lesson's M=1 RA
 * advertises its prefix with A=0 (RFC 4861 §4.6.2: not for autonomous
 * configuration; the simulator gives no SLAAC address then), so such a host
 * is left without a global address.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { applyRouterAdvertisement, buildRouterAdvertisement } from '../../src/simulation/icmpv6';
import {
  HOST_MAC,
  RA_PREFIX,
  resolveSlaacMode,
  type SlaacFlags,
  type SlaacResolution,
} from './dhcpv6SlaacChallenges';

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

/** The flags the rule break is asked about. */
export const RULE_BREAK_FLAGS: SlaacFlags = 'managed';

/** The prefix's A flag in the lesson's RA: off when M=1, on otherwise. */
export function prefixAutonomous(flags: SlaacFlags): boolean {
  return flags !== 'managed';
}

/** What a host configures when it reads the RA but never runs DHCPv6, whatever M and O say. */
export function resolveIgnoringFlags(flags: SlaacFlags): SlaacResolution {
  const ra = applyRouterAdvertisement(
    buildRouterAdvertisement({
      prefix: RA_PREFIX,
      managed: flags === 'managed',
      otherConfig: flags === 'other',
    }),
    HOST_MAC,
  );
  return { address: ra.slaacAddress ?? 'unassigned', dns: 'none', mode: ra.mode };
}

/** The host's result for the asked flags, with the rule on or off. */
export function hostResult(followsFlags: boolean): SlaacResolution {
  return followsFlags ? resolveSlaacMode(RULE_BREAK_FLAGS) : resolveIgnoringFlags(RULE_BREAK_FLAGS);
}

export function dhcpv6SlaacRuleBreak(): RuleBreakSpec {
  const on = hostResult(true);
  const off = hostResult(false);
  const answer =
    off.address === 'unassigned'
      ? 'no-address'
      : off.address === on.address
        ? 'same'
        : 'slaac-address';
  const otherOff = resolveIgnoringFlags('other');
  return {
    id: 'dhcpv6-no-client',
    rule: {
      en: 'A Router Advertisement’s M flag tells hosts that addresses are available from DHCPv6, and its O flag that other settings such as DNS are (RFC 4861 §4.2). The flags are advice, not a requirement, but most hosts follow them and run DHCPv6.',
      ja: 'ルータ広告（RA）の M フラグは「アドレスは DHCPv6 でもらえる」、O フラグは「DNS などそれ以外の設定は DHCPv6 でもらえる」とホストに伝えます（RFC 4861 §4.2）。フラグは助言で義務ではありませんが、ほとんどのホストはそれに従って DHCPv6 を使います。',
    },
    question: {
      en: `This lesson’s router sends M=1 and advertises its prefix ${RA_PREFIX} with A=0. Some hosts (Android, for one) never run DHCPv6 for addresses. What does such a host end up with on this network?`,
      ja: `このレッスンのルータは M=1 を送り、プレフィックス ${RA_PREFIX} を A=0 で広告しています。ホストの中には（たとえば Android のように）アドレスのために DHCPv6 を使わないものがあります。そうしたホストは、このネットワークでどうなるでしょう？`,
    },
    options: [
      {
        id: 'slaac-address',
        label: {
          en: 'It builds its own address from the prefix in the RA and its MAC, but has no DNS server.',
          ja: 'RA にあるプレフィックスと MAC から自分でアドレスを作るが、DNS サーバーはない。',
        },
      },
      {
        id: 'same',
        label: {
          en: 'The same as before: the router hands out the address in the RA itself.',
          ja: '前と同じ。アドレスはルータが RA の中で渡している。',
        },
      },
      {
        id: 'no-address',
        label: {
          en: 'No global address and no DNS server: only its link-local address is left.',
          ja: 'グローバルアドレスも DNS サーバーもなく、リンクローカルアドレスだけが残る。',
        },
      },
    ],
    answer,
    withRule: {
      en: `A host that follows M=1 runs DHCPv6 and leases ${on.address} with DNS ${on.dns}; the server records which host has that address.`,
      ja: `M=1 に従うホストは DHCPv6 を使い、${on.address} を借りて DNS ${on.dns} も受け取ります。サーバーはどのホストがそのアドレスを持つかを記録します。`,
    },
    withoutRule: {
      en: `A host that never runs DHCPv6 has global address ${off.address} and DNS server ${off.dns}: the prefix carries A=0, so it must not build an address from it (RFC 4862 §5.5.3), and it can talk only on its own link with its link-local address. With M=0 O=1 the prefix carries A=1, so the same host would build ${otherOff.address}, but its DNS server would still be ${otherOff.dns}: it could reach addresses but not names.`,
      ja: `DHCPv6 を使わないホストは、グローバルアドレスが${off.address === 'unassigned' ? '未割り当て' : ` ${off.address} `}、DNS サーバーは${off.dns === 'none' ? 'なし' : ` ${off.dns} `}です。プレフィックスが A=0 なので、そこから自分でアドレスを作ってはならず（RFC 4862 §5.5.3）、リンクローカルアドレスで自分のリンクの中しか通信できません。M=0 O=1 ならプレフィックスは A=1 なので、同じホストは ${otherOff.address} を作れますが、DNS サーバーは${otherOff.dns === 'none' ? 'なし' : ` ${otherOff.dns} `}のままで、アドレスには届いても名前は引けません。`,
    },
    protects: {
      en: `The M and O flags let one RA tell every host on the link where its configuration lives, without configuring any host by hand. Because they are advice, a network that sets A=0 and hands out addresses such as ${on.address} only by DHCPv6 leaves hosts without a DHCPv6 client unconnected; that is why many networks keep A=1 alongside M=1, or send DNS in the RA itself (RDNSS, RFC 8106).`,
      ja: `M と O のフラグがあるので、1 つの RA でリンク上のすべてのホストに「設定がどこにあるか」を伝えられ、ホストを 1 台ずつ設定せずに済みます。ただし助言にすぎないので、A=0 にして ${on.address} のようなアドレスを DHCPv6 だけで配るネットワークでは、DHCPv6 クライアントを持たないホストがつながりません。そのため多くのネットワークは M=1 と一緒に A=1 も残すか、DNS を RA 自体で送ります（RDNSS、RFC 8106）。`,
    },
  };
}
