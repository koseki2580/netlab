/**
 * "What if a rule broke?" for the DHCP lease lesson (REQ-451): at T2 a client
 * whose renewals went unanswered enters REBINDING and broadcasts its
 * DHCPREQUEST to any server (RFC 2131 §4.4.5). With that rule off, the client
 * only ever unicasts to the server that died, so it loses its address at
 * expiry even though server B is up and would have extended the lease.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { leaseTimes, simulateLease, type LeaseOutcome } from './dhcpLease';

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

const H = 3600;
/** The lesson's asked case: an 8-hour lease, server A dies after 1 hour; here server B is up. */
export const LEASE_H = 8;
export const DOWN_H = 1;

export function rebindOutcome(rebinds: boolean): LeaseOutcome {
  return simulateLease({ leaseS: LEASE_H * H, serverDownS: DOWN_H * H, serverB: true, rebinds });
}

const hours = (s: number) => Number((s / H).toFixed(2));
const requests = (outcome: LeaseOutcome, kind: 'renew' | 'rebind') =>
  outcome.events.filter((event) => event.kind === kind).length;

export function dhcpLeaseRuleBreak(): RuleBreakSpec {
  const on = rebindOutcome(true);
  const off = rebindOutcome(false);
  const times = leaseTimes(LEASE_H * H);
  const answer =
    off.addressLostS === null
      ? 'kept'
      : off.addressLostS === times.t2S
        ? 'lost-at-t2'
        : 'lost-at-expiry';
  const rebindAt = on.events.find((event) => event.kind === 'rebind')!.atS;
  const lostAt = off.addressLostS ?? 0;
  return {
    id: 'dhcp-lease-rebind',
    rule: {
      en: 'At T2 (7/8 of the lease), a client whose renewals went unanswered stops asking only its own server and broadcasts its DHCPREQUEST to any server: rebinding (the REBINDING state, RFC 2131 §4.4.5).',
      ja: 'T2（リースの 7/8）になっても更新に応答がなければ、クライアントは自分のサーバだけに頼むのをやめ、DHCPREQUEST をどのサーバ宛てにもブロードキャストします（再バインド、RFC 2131 §4.4.5）。',
    },
    question: {
      en: `A laptop has a ${LEASE_H}-hour lease from server A. Server A crashes ${DOWN_H} hour later and stays down; server B, which knows the laptop's lease, is up. If the laptop never broadcast at T2 and kept asking only server A, what would happen?`,
      ja: `ノート PC がサーバ A から ${LEASE_H} 時間のリースを受け取っています。${DOWN_H} 時間後にサーバ A が落ちて戻りません。ノート PC のリースを知っているサーバ B は動いています。ノート PC が T2 でブロードキャストせず、サーバ A にだけ頼み続けたら、どうなるでしょう？`,
    },
    options: [
      {
        id: 'kept',
        label: {
          en: 'Nothing changes: server B hears the renewals and answers them.',
          ja: '何も変わらない。サーバ B が更新要求を聞きつけて応答する。',
        },
      },
      {
        id: 'lost-at-t2',
        label: {
          en: 'The laptop drops its address at T2.',
          ja: 'ノート PC は T2 でアドレスを手放す。',
        },
      },
      {
        id: 'lost-at-expiry',
        label: {
          en: 'The laptop keeps working until the lease runs out, then loses its address.',
          ja: 'リースが切れるまでは使えるが、切れた時点でアドレスを失う。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With rebinding, ${requests(on, 'renew')} unicast renewals to A go unanswered, then at ${hours(rebindAt)} h the first broadcast is answered by server B. The laptop keeps its address on a new ${LEASE_H}-hour lease, which now runs to ${hours(on.lastLease.expiryS)} h.`,
      ja: `再バインドがあると、A へのユニキャストの更新要求 ${requests(on, 'renew')} 回は応答がありませんが、${hours(rebindAt)} 時間後の最初のブロードキャストにサーバ B が応答します。ノート PC はアドレスを保ったまま新しい ${LEASE_H} 時間のリースを得て、期限は ${hours(on.lastLease.expiryS)} 時間後まで延びます。`,
    },
    withoutRule: {
      en: `Without rebinding, the laptop sends ${requests(off, 'renew')} unicast renewals to the dead server A, all unanswered. Server B never hears a broadcast, so at ${hours(lostAt)} h the lease expires, the address is removed and the laptop starts over with DHCPDISCOVER.`,
      ja: `再バインドがないと、ノート PC は落ちたサーバ A へユニキャストの更新要求を ${requests(off, 'renew')} 回送り、どれも応答がありません。サーバ B にはブロードキャストが一度も届かないので、${hours(lostAt)} 時間後にリースが切れ、アドレスを削除して DHCPDISCOVER から始め直します。`,
    },
    protects: {
      en: `Rebinding is what lets a second server keep a client going when its own server dies: here it turns a lost address at ${hours(lostAt)} h into a lease running to ${hours(on.lastLease.expiryS)} h. T2 is late on purpose (${hours(times.t2S)} h of ${LEASE_H}), so a client first gives its own server a fair chance, and still leaves ${hours(times.expiryS - times.t2S)} h for another server to answer.`,
      ja: `再バインドがあるからこそ、自分のサーバが落ちても別のサーバがクライアントを支えられます。この例では ${hours(lostAt)} 時間後のアドレス喪失が、${hours(on.lastLease.expiryS)} 時間後まで続くリースに変わります。T2 がわざと遅い（${LEASE_H} 時間のうち ${hours(times.t2S)} 時間後）のは、まず自分のサーバに十分な機会を与えるためで、それでも別のサーバが応答する時間が ${hours(times.expiryS - times.t2S)} 時間残ります。`,
    },
  };
}
