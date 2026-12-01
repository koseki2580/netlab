/**
 * "What if a rule broke?" for the Multipath TCP lesson (REQ-451): coupled
 * congestion control, RFC 6356. Its goal 2, "Do no harm" (§1), is that a
 * multipath flow should not take up more capacity from any of the resources
 * shared by its different paths than if it were a single flow using only one
 * of these paths; the "Linked Increases" algorithm (§3, which states what it MUST do)
 * couples the subflows' window increases to meet it. RFC 6356 is
 * Experimental: its MUSTs describe the algorithm, and the goal itself is a
 * "should"; nothing mandates deploying it.
 *
 * With the coupling off, each subflow is a TCP flow of its own, so a
 * connection with more subflows takes more of a shared bottleneck.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { BOTTLENECK, bottleneckShares, type Shares } from './mptcp';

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

/** The question's MPTCP connection opens this many subflows. */
export const RULE_SUBFLOWS = 4;

/** The question's bottleneck: RULE_SUBFLOWS subflows and one TCP flow, coupled or not. */
export function ruleShares(coupled: boolean): Shares {
  return bottleneckShares(RULE_SUBFLOWS, coupled);
}

export function mptcpRuleBreak(): RuleBreakSpec {
  const on = ruleShares(true);
  const off = ruleShares(false);
  const n = RULE_SUBFLOWS;
  // The share each option claims, computed the way the option argues.
  const claims: Record<string, number> = {
    half: on.mptcpPct,
    'two-thirds': bottleneckShares(2, false).mptcpPct,
    'four-fifths': Math.round((n / (n + 1)) * 100),
    all: 100,
  };
  const answer = Object.keys(claims).find((id) => claims[id] === off.mptcpPct) ?? 'none';
  const pctMbps = (pct: number) => (BOTTLENECK.mbps * pct) / 100;
  return {
    id: 'mptcp-coupled-cc',
    rule: {
      en: 'The subflows’ congestion control is coupled (“Linked Increases”, RFC 6356): at a shared bottleneck, the connection should take no more than one TCP flow would.',
      ja: 'サブフローの輻輳制御は連携させます（Linked Increases、RFC 6356）。共有するボトルネックでは、接続全体で TCP フロー 1 本分より多くを取らないようにします。',
    },
    question: {
      en: `One MPTCP connection opens ${n} subflows, and all of them cross the same ${BOTTLENECK.mbps} Mbit/s bottleneck as one regular TCP flow. If each subflow ran its own congestion control, with no coupling, what share of the bottleneck would the MPTCP connection get?`,
      ja: `1 つの MPTCP 接続が ${n} 本のサブフローを開き、そのすべてがふつうの TCP フロー 1 本と同じ ${BOTTLENECK.mbps} Mbit/s のボトルネックを通ります。サブフローがそれぞれ独立に輻輳制御を行い、連携しなかったとしたら、MPTCP 接続はボトルネックのどれだけを取るでしょう？`,
    },
    options: [
      {
        id: 'half',
        label: {
          en: `${claims.half} % (${pctMbps(claims.half!)} Mbit/s): TCP’s congestion control already shares fairly between connections.`,
          ja: `${claims.half} %（${pctMbps(claims.half!)} Mbit/s）。TCP の輻輳制御が、もともと接続どうしで公平に分けるから。`,
        },
      },
      {
        id: 'two-thirds',
        label: {
          en: `${claims['two-thirds']} %: MPTCP counts as two flows, one per kind of path.`,
          ja: `${claims['two-thirds']} %。MPTCP は経路の種類ごとに 1 本、合わせて 2 本分と数えられるから。`,
        },
      },
      {
        id: 'four-fifths',
        label: {
          en: `${claims['four-fifths']} % (${pctMbps(claims['four-fifths']!)} Mbit/s): each subflow takes a TCP flow’s share.`,
          ja: `${claims['four-fifths']} %（${pctMbps(claims['four-fifths']!)} Mbit/s）。サブフローが 1 本ずつ TCP 1 本分を取るから。`,
        },
      },
      {
        id: 'all',
        label: {
          en: 'Nearly all of it: the TCP flow is starved.',
          ja: 'ほぼすべて。TCP フローは何も送れなくなる。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With coupling, the ${n} subflows together settle at ${on.mptcpWindow} segments, the same as the TCP flow’s ${on.tcpWindow}: MPTCP gets ${on.mptcpMbps} Mbit/s (${on.mptcpPct} %) and the TCP flow ${on.tcpMbps} Mbit/s.`,
      ja: `連携させると、${n} 本のサブフローは合わせて ${on.mptcpWindow} セグメントに落ち着き、TCP フローの ${on.tcpWindow} と同じになります。MPTCP は ${on.mptcpMbps} Mbit/s（${on.mptcpPct} %）、TCP フローは ${on.tcpMbps} Mbit/s です。`,
    },
    withoutRule: {
      en: `Without it, each subflow settles at a full TCP window (${off.tcpWindow} segments), ${off.mptcpWindow} segments in all: MPTCP gets ${off.mptcpMbps} Mbit/s (${off.mptcpPct} %) and the TCP flow is left with ${off.tcpMbps} Mbit/s.`,
      ja: `連携させないと、各サブフローが TCP 1 本分のウィンドウ（${off.tcpWindow} セグメント）に落ち着き、合わせて ${off.mptcpWindow} セグメントになります。MPTCP は ${off.mptcpMbps} Mbit/s（${off.mptcpPct} %）を取り、TCP フローに残るのは ${off.tcpMbps} Mbit/s です。`,
    },
    protects: {
      en: `Coupling keeps MPTCP from harming the flows it shares a link with: the other user keeps ${on.tcpMbps} Mbit/s instead of ${off.tcpMbps} Mbit/s, and opening more subflows buys no larger share. MPTCP may still move its traffic to the less congested path.`,
      ja: `連携のおかげで、MPTCP はリンクを分け合うほかのフローを害しません。ほかの利用者は ${off.tcpMbps} Mbit/s ではなく ${on.tcpMbps} Mbit/s を保てて、サブフローを増やしても取り分は増えません。それでも、混んでいない経路へ通信を寄せることはできます。`,
    },
  };
}
