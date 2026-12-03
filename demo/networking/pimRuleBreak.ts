/**
 * "What if a rule broke?" for the PIM lesson (REQ-451): the RPF check. A
 * router forwards an (S,G) packet only if it arrived on the interface towards
 * the source (RFC 7761 §4.2, the incoming-interface check; once a last-hop
 * router's SPT bit is set it drops the copies still coming down the shared
 * tree). At the moment of the switch both trees carry the source's packets;
 * with the check off, a last-hop router whose two trees arrive from different
 * neighbours hands every packet to its hosts twice.
 *
 * Simplified as in `pim.ts`: each upstream router sends one copy per packet on
 * a link (its (S,G) and (*,G) entries share the link), so a receiver whose two
 * trees arrive from the same neighbour gets one copy either way.
 */
import type { Bilingual } from '../components/LessonChallenges';
import {
  DEFAULT_RP,
  RECEIVERS,
  rpfCheck,
  viaSharedTree,
  viaSourceTree,
  type RouterId,
} from './pim';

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

/** The RP the rule break is asked about. */
export const RULE_BREAK_RP: RouterId = DEFAULT_RP;

export interface SwitchCopies {
  readonly receiver: RouterId;
  /** The neighbours the packet arrives from: the shared tree's, then the source tree's (deduplicated). */
  readonly arrivals: readonly RouterId[];
  /** The neighbour towards the source. */
  readonly rpfNeighbour: RouterId;
  /** Copies of each packet the router hands to its hosts. */
  readonly copies: number;
}

/** Each receiver at the switch, while both the shared and the source tree carry the packets. */
export function switchCopies(rp: RouterId, rpfChecks: boolean): SwitchCopies[] {
  const shared = viaSharedTree(rp).deliveries;
  const source = viaSourceTree(rp).deliveries;
  return RECEIVERS.map((receiver, i) => {
    const lastHop = (path: readonly RouterId[]) => path[path.length - 2]!;
    const arrivals = [...new Set([lastHop(shared[i]!.path), lastHop(source[i]!.path)])];
    const accepted = arrivals.filter(
      (from) => !rpfChecks || rpfCheck(receiver, from, { tree: 'source' }).accepted,
    );
    return {
      receiver,
      arrivals,
      rpfNeighbour: rpfCheck(receiver, arrivals[0]!, { tree: 'source' }).rpfNeighbour!,
      copies: accepted.length,
    };
  });
}

export interface SwitchSummary {
  /** Copies of one packet handed to hosts, all receivers together. */
  readonly total: number;
  /** The receivers that hand each packet over more than once. */
  readonly doubled: readonly RouterId[];
  /** Copies refused by the check. */
  readonly dropped: number;
}

export function switchSummary(rpfChecks: boolean, rp: RouterId = RULE_BREAK_RP): SwitchSummary {
  const rows = switchCopies(rp, rpfChecks);
  return {
    total: rows.reduce((sum, row) => sum + row.copies, 0),
    doubled: rows.filter((row) => row.copies > 1).map((row) => row.receiver),
    dropped: rows.reduce((sum, row) => sum + row.arrivals.length - row.copies, 0),
  };
}

export function pimRuleBreak(): RuleBreakSpec {
  const on = switchSummary(true);
  const off = switchSummary(false);
  const answer = off.total === 0 ? 'lost' : off.doubled.length > 0 ? 'duplicates' : 'nothing';
  const doubledEn = off.doubled.join(' and ');
  const doubledJa = off.doubled.join(' と ');
  const receivers = RECEIVERS.length;
  return {
    id: 'pim-rpf-check',
    rule: {
      en: 'A router forwards a source’s packet only if it arrived from the neighbour the router itself would use to reach that source: the RPF check (RFC 7761 §4.2).',
      ja: 'ルータは、送信元のパケットが「自分がその送信元へ向かうときに使う隣接ルータ」から届いたときだけ転送します。これが RPF チェックです（RFC 7761 §4.2）。',
    },
    question: {
      en: `The RP is on ${RULE_BREAK_RP}. At the moment the last-hop routers switch, the shared tree and the source tree both still carry the source’s packets. If no router made the RPF check, what would the receivers see?`,
      ja: `RP は ${RULE_BREAK_RP} にあります。ラストホップルータが切り替える瞬間は、共有ツリーと送信元ツリーの両方がまだ送信元のパケットを運んでいます。どのルータも RPF チェックをしなかったら、受信者には何が見えるでしょう？`,
    },
    options: [
      {
        id: 'nothing',
        label: {
          en: 'Nothing: each tree is loop-free, so every receiver still gets one copy of each packet.',
          ja: '何も変わらない。どちらのツリーにもループはないので、どの受信者も各パケットを 1 つずつ受け取る。',
        },
      },
      {
        id: 'duplicates',
        label: {
          en: 'Some receivers get every packet twice, one copy down each tree.',
          ja: '一部の受信者が、各パケットを 2 回ずつ受け取る。それぞれのツリーから 1 つずつ届く。',
        },
      },
      {
        id: 'lost',
        label: {
          en: 'The receivers get nothing: the RPF check is what lets the packets in.',
          ja: '受信者に何も届かなくなる。パケットを通しているのは RPF チェックだから。',
        },
      },
      {
        id: 'loop',
        label: {
          en: 'The packets circle between the routers until their TTL runs out.',
          ja: 'パケットがルータの間を回り続け、TTL が尽きるまで消えない。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With the check, each packet reaches the ${receivers} receivers ${on.total} times in all, once each: ${on.dropped} copies coming down the shared tree arrive from a neighbour that is not on the way to the source and are dropped.`,
      ja: `チェックがあると、各パケットは ${receivers} つの受信者に合わせて ${on.total} 回、それぞれ 1 回ずつ届きます。共有ツリーを下りてきた ${on.dropped} つのコピーは、送信元へ向かう道にない隣接ルータから届くので捨てられます。`,
    },
    withoutRule: {
      en: `Without it, each packet reaches the receivers ${off.total} times: ${doubledEn} take one copy from the RP’s tree and another from the source tree, and pass both to their hosts. Nothing loops, because every router still forwards only down its own tree branches.`,
      ja: `チェックがないと、各パケットは受信者に合わせて ${off.total} 回届きます。${doubledJa} は RP のツリーと送信元ツリーから 1 つずつコピーを受け取り、両方をホストに渡します。どのルータも自分のツリーの枝にしか転送しないので、ループは起きません。`,
    },
    protects: {
      en: `The RPF check makes each router take a packet from one place only, the way back to the source. Here it removes ${off.total - on.total} duplicate copies of every packet at the switch, so a video stream is not played twice and the switch can happen without the hosts noticing. Where packets are flooded instead (PIM dense mode, RFC 3973), the same check is also what stops them from looping.`,
      ja: `RPF チェックは、各ルータがパケットを「送信元へ戻る道」の 1 か所からだけ受け取るようにします。この構成では切り替えのとき、各パケットの重複コピーを ${off.total - on.total} つ取り除くので、映像が二重に再生されることもなく、ホストに気付かれずに切り替えられます。パケットを全体に流す方式（PIM デンスモード、RFC 3973）では、同じチェックがループも止めています。`,
    },
  };
}
