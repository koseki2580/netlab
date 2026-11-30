/**
 * "What if a rule broke?" for the SCTP lesson (REQ-451): the RTO doubles on
 * every T3-rtx timeout (RFC 9260 §6.3.3 rule E2, "back off the timer"). With
 * the doubling off, the RFC defaults give up on a path after six quick
 * timeouts — so a primary that is only out for a moment is declared dead
 * before it comes back.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { defaultFailoverParams, failover, type Failover } from './sctp';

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

/** The primary is out this long, then works again: a short outage, not a dead path. */
export const OUTAGE_MS = 10_000;

export interface OutageResult {
  /** Timeouts on the primary (each one is an error) before a retransmission gets through. */
  readonly errors: number;
  /** When the primary is marked inactive, or null if it never is. */
  readonly inactiveMs: number | null;
}

/**
 * The primary drops every packet sent before `outageMs`. A timeout fires for
 * each lost transmission; the primary is marked inactive at the
 * (Path.Max.Retrans + 1)-th one.
 */
export function outage(backoff: boolean, outageMs: number = OUTAGE_MS): OutageResult {
  const params = { ...defaultFailoverParams(), backoff };
  const result: Failover = failover(params);
  // A timeout belongs to the transmission sent when the previous one fired.
  const lost = result.timeouts.filter((timeout) => timeout.atMs - timeout.rtoMs < outageMs);
  const inactive = lost.length > params.pathMaxRetrans;
  return {
    errors: lost.length,
    inactiveMs: inactive ? result.failoverMs : null,
  };
}

export function sctpRuleBreak(): RuleBreakSpec {
  const pmr = defaultFailoverParams().pathMaxRetrans;
  const on = outage(true);
  const off = outage(false);
  const onRtos = failover(defaultFailoverParams()).timeouts.map((x) => x.rtoMs / 1000);
  const answer =
    off.inactiveMs === null
      ? 'kept'
      : off.inactiveMs < OUTAGE_MS
        ? 'dropped-early'
        : 'dropped-later';
  const s = (ms: number) => Number((ms / 1000).toFixed(1));
  const outageS = s(OUTAGE_MS);
  const offAt = off.inactiveMs ?? 0;
  return {
    id: 'sctp-backoff',
    rule: {
      en: 'Each retransmission timeout doubles the RTO (RFC 9260 §6.3.3, rule E2).',
      ja: '再送タイムアウトのたびに RTO を 2 倍にします（RFC 9260 §6.3.3 の規則 E2）。',
    },
    question: {
      en: `With the RFC defaults, the primary path stops carrying packets for ${outageS} s and then works again. If the RTO stayed at 1 s instead of doubling, what would happen to the primary?`,
      ja: `RFC の初期値のまま、プライマリ経路が ${outageS} 秒だけパケットを運ばなくなり、そのあと元に戻ります。RTO を 2 倍にせず 1 秒のままにしたら、プライマリはどうなるでしょう？`,
    },
    options: [
      {
        id: 'kept',
        label: {
          en: 'Nothing changes: A keeps the primary, as it does with doubling.',
          ja: '何も変わらない。2 倍にするときと同じく、A はプライマリを使い続ける。',
        },
      },
      {
        id: 'dropped-early',
        label: {
          en: 'A marks the primary inactive before it comes back.',
          ja: 'プライマリが戻る前に、A はそれを使用不可とみなす。',
        },
      },
      {
        id: 'dropped-later',
        label: {
          en: 'A marks the primary inactive, but only after it is already back.',
          ja: 'A はプライマリを使用不可とみなすが、それはプライマリが戻ったあと。',
        },
      },
      {
        id: 'abort',
        label: {
          en: 'The whole association is aborted.',
          ja: 'アソシエーション全体が中断される。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With doubling the timeouts wait ${onRtos.slice(0, on.errors).join(', ')} s, so only ${on.errors} transmissions fall inside the ${outageS}-s outage: ${on.errors} errors, not more than Path.Max.Retrans = ${pmr}. The retransmission after that gets through and A keeps the primary.`,
      ja: `2 倍にすると待ち時間は ${onRtos.slice(0, on.errors).join('、')} 秒と伸びるので、${outageS} 秒の断のあいだに送るのは ${on.errors} 回だけです。エラーは ${on.errors} で Path.Max.Retrans = ${pmr} を超えません。その次の再送が届き、A はプライマリを使い続けます。`,
    },
    withoutRule: {
      en: `With the RTO fixed at 1 s, A retransmits every second into the outage. The error count passes ${pmr} at ${s(offAt)} s, and A marks inactive a primary that would have worked again ${s(OUTAGE_MS - offAt)} s later.`,
      ja: `RTO が 1 秒のままだと、A は断のあいだ毎秒再送します。エラーは ${s(offAt)} 秒で ${pmr} を超え、経路が戻る ${s(OUTAGE_MS - offAt)} 秒前に、A はあと少しで戻るプライマリを使用不可とみなします。`,
    },
    protects: {
      en: `Doubling spreads the ${pmr + 1} tries that Path.Max.Retrans allows over ${s(failover(defaultFailoverParams()).failoverMs)} s instead of ${s(offAt)} s, so a short outage or a burst of congestion does not make a healthy path look dead, and a congested path is not hit with a retransmission every second.`,
      ja: `2 倍にすることで、Path.Max.Retrans が許す ${pmr + 1} 回の試行は ${s(offAt)} 秒ではなく ${s(failover(defaultFailoverParams()).failoverMs)} 秒にわたって広がります。だから短い断や一時的な混雑で正常な経路が死んだように見えることはなく、混雑した経路に毎秒再送を浴びせることもありません。`,
    },
  };
}
