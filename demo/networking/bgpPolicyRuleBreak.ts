/**
 * "What if a rule broke?" for the BGP policy lesson (REQ-451): the well-known
 * NO_EXPORT community (RFC 1997): a router that receives a route carrying it
 * MUST NOT advertise it outside its AS (or confederation). With receivers
 * ignoring it, E2 sends the customer's route over eBGP and AS65002 holds it.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { propagate, type RouterId } from './bgpPolicy';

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

export interface NoExportResult {
  /** Routers other than the customer that hold the route. */
  readonly holders: readonly RouterId[];
  /** Whether AS65002 holds it. */
  readonly leaked: boolean;
  /** eBGP advertisements AS65001 sends out with it. */
  readonly sentOut: number;
}

export function noExportResult(honourNoExport: boolean): NoExportResult {
  const states = propagate('no-export', { honourNoExport });
  const as65001 = states.filter((router) => router.as === 65001);
  return {
    holders: states.filter((router) => router.id !== 'cust' && router.holds).map((r) => r.id),
    leaked: states.find((router) => router.id === 'peer')!.holds,
    sentOut: as65001.reduce(
      (sum, router) => sum + router.advertisesTo.filter((to) => to === 'peer').length,
      0,
    ),
  };
}

const NAME: Record<RouterId, string> = {
  cust: 'AS65000',
  e1: 'E1',
  c1: 'C1',
  e2: 'E2',
  peer: 'AS65002',
};

export function bgpPolicyRuleBreak(): RuleBreakSpec {
  const on = noExportResult(true);
  const off = noExportResult(false);
  const answer = off.leaked
    ? 'leak'
    : off.holders.length < on.holders.length
      ? 'inside-lost'
      : 'nothing';
  const list = (ids: readonly RouterId[], sep: string) => ids.map((id) => NAME[id]).join(sep);
  return {
    id: 'bgp-no-export',
    rule: {
      en: 'A router that receives a route tagged NO_EXPORT does not advertise it to any eBGP peer outside its AS (RFC 1997).',
      ja: 'NO_EXPORT の付いた経路を受け取ったルータは、自分の AS の外の eBGP ピアにはその経路を広告しません（RFC 1997）。',
    },
    question: {
      en: 'The customer in AS65000 tags 198.51.100.0/24 NO_EXPORT and sends it to E1 in AS65001. If the routers of AS65001 ignored the tag, what would change?',
      ja: 'AS65000 の顧客が 198.51.100.0/24 に NO_EXPORT を付けて AS65001 の E1 へ送ります。AS65001 のルータがこのタグを無視したら、何が変わるでしょう？',
    },
    options: [
      {
        id: 'nothing',
        label: {
          en: 'Nothing: the customer enforces NO_EXPORT itself, so the route still stops at AS65001.',
          ja: '何も変わらない。NO_EXPORT は顧客自身が守らせるので、経路はやはり AS65001 で止まる。',
        },
      },
      {
        id: 'inside-lost',
        label: {
          en: 'Only E1 keeps the route: C1 and E2 no longer get it.',
          ja: '経路を持つのは E1 だけになり、C1 と E2 には届かなくなる。',
        },
      },
      {
        id: 'leak',
        label: {
          en: 'E2 sends the route over eBGP, and AS65002 ends up with it.',
          ja: 'E2 が経路を eBGP で送り、AS65002 も経路を持つようになる。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With the rule, ${on.holders.length} routers hold the route (${list(on.holders, ', ')}), all inside AS65001, and AS65001 sends it out ${on.sentOut} times.`,
      ja: `規則があると、経路を持つのは ${on.holders.length} 台（${list(on.holders, '、')}）で、すべて AS65001 の中です。AS65001 が外へ送る回数は ${on.sentOut} 回です。`,
    },
    withoutRule: {
      en: `Without it, ${off.holders.length} routers hold the route (${list(off.holders, ', ')}): E2 treats it like any other route and sends it over eBGP (${off.sentOut} advertisement out of AS65001), so AS65002 now has it. Inside AS65001 nothing looks different.`,
      ja: `規則がないと、経路を持つのは ${off.holders.length} 台（${list(off.holders, '、')}）になります。E2 はほかの経路と同じように扱い、eBGP で ${off.sentOut} 回送るので、AS65002 も経路を持ちます。AS65001 の中から見ると何も変わりません。`,
    },
    protects: {
      en: `NO_EXPORT is a promise the customer cannot keep alone: only the receiving AS can stop the route at its edge. Here it keeps ${off.holders.length - on.holders.length} outside AS (AS65002) from learning a route meant only for steering traffic inside AS65001. A more specific route like that, leaked to the rest of the Internet, would pull traffic toward it, because longer prefixes win.`,
      ja: `NO_EXPORT は、顧客だけでは守れない約束です。経路を境界で止められるのは受け取った AS だけです。この構成では、AS65001 の中で通信を振り分けるためだけの経路を、外の AS ${off.holders.length - on.holders.length} つに知られずに済みます。そうした細かい経路がインターネットの残りへ漏れると、プレフィックスが長いほうが優先されるので、通信がそちらへ引き寄せられてしまいます。`,
    },
  };
}
