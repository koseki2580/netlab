/**
 * "What if a rule broke?" for the BFD lesson (REQ-451): when a BFD session
 * goes down, BFD tells its client, the routing protocol, which takes the
 * neighbour down at once (RFC 5882 §4.2). With that notice ignored, BFD still
 * detects the failure in under a second, but traffic keeps going into the
 * dead path until OSPF's own 40-s dead timer runs out.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { DETECTORS, RECONVERGE_MS, bfdDetector, outage } from './bfd';
import { START_TIMERS, type BfdTimers } from './bfdChallenges';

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

/** The routing protocol BFD serves: OSPF with its defaults (hello 10 s, dead 40 s). */
export const OSPF_DEFAULT = DETECTORS.find((detector) => detector.id === 'ospf-default')!;

const s = (ms: number) => Number((ms / 1000).toFixed(1));
const n = (value: number) => value.toLocaleString('en-US');

/** For the lesson's BFD timers, a failure just after a BFD packet (the worst case). */
export function bfdRuleBreak(timers: BfdTimers = START_TIMERS): RuleBreakSpec {
  const bfd = bfdDetector(timers.intervalMs, timers.multiplier);
  const on = outage(bfd, 0);
  const off = outage(bfd, 0, OSPF_DEFAULT);
  const plainOspf = outage(OSPF_DEFAULT, 0);
  const answer =
    off.lostPackets === plainOspf.lostPackets
      ? 'as-without-bfd'
      : off.lostPackets === on.lostPackets
        ? 'as-with-bfd'
        : 'between';
  const timersText = `${timers.intervalMs} ms × ${timers.multiplier}`;
  return {
    id: 'bfd-tells-routing',
    rule: {
      en: 'When the BFD session goes down, BFD tells the routing protocol that uses it, and the routing protocol takes that neighbour down at once (RFC 5882 §4.2).',
      ja: 'BFD セッションがダウンしたら、BFD はそれを使うルーティングプロトコルに知らせ、ルーティングプロトコルはその隣接をすぐにダウンさせます（RFC 5882 §4.2）。',
    },
    question: {
      en: `OSPF runs with its defaults (hello 10 s, dead 40 s) plus BFD ${timersText}. The far end dies just after a BFD packet. If OSPF ignored BFD's "down" and waited for its own timers, how much traffic would be lost?`,
      ja: `OSPF は初期設定（hello 10 秒、dead 40 秒）のままで、BFD ${timersText} も動かしています。BFD パケットの直後に相手が止まりました。OSPF が BFD の「ダウン」を無視して自分のタイマーを待ったら、どれだけのトラフィックが失われるでしょう？`,
    },
    options: [
      {
        id: 'as-with-bfd',
        label: {
          en: 'About as little as with BFD: BFD has already seen the failure.',
          ja: 'BFD があるときと同じくらい少ない。BFD はもう障害を検出しているから。',
        },
      },
      {
        id: 'none',
        label: {
          en: 'None: BFD moves the traffic to the other path by itself.',
          ja: 'まったく失われない。BFD が自分でトラフィックを別の経路へ移すから。',
        },
      },
      {
        id: 'as-without-bfd',
        label: {
          en: 'As much as with no BFD at all.',
          ja: 'BFD がまったくないときと同じだけ失われる。',
        },
      },
      {
        id: 'between',
        label: {
          en: 'Somewhere in between: OSPF notices sooner because BFD packets stopped.',
          ja: 'その中間くらい。BFD パケットが止まったので OSPF も早めに気づく。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With the notice, BFD declares the session down after ${n(on.detectMs)} ms, OSPF takes the neighbour down at once, and with ${RECONVERGE_MS} ms to recompute routes the outage is ${n(on.outageMs)} ms: ${n(on.lostPackets)} packets lost.`,
      ja: `通知があると、BFD は ${n(on.detectMs)} ms でセッションをダウンと判断し、OSPF はすぐに隣接をダウンさせます。経路の再計算 ${RECONVERGE_MS} ms を足して、断は ${n(on.outageMs)} ms、失われるパケットは ${n(on.lostPackets)} 個です。`,
    },
    withoutRule: {
      en: `Without it, BFD still sees the failure at ${n(on.detectMs)} ms, but nothing acts on that. OSPF declares the neighbour down only when its dead timer runs out at ${s(off.detectMs)} s, so the outage is ${s(off.outageMs)} s and ${n(off.lostPackets)} packets are lost, exactly as with no BFD.`,
      ja: `通知がないと、BFD は ${n(on.detectMs)} ms で障害を検出しても、それに基づいて動くものがありません。OSPF が隣接をダウンさせるのは dead タイマーが切れる ${s(off.detectMs)} 秒後なので、断は ${s(off.outageMs)} 秒、失われるパケットは ${n(off.lostPackets)} 個で、BFD がないときとまったく同じです。`,
    },
    protects: {
      en: `BFD only detects; it does not reroute anything. Its speed is worth something only because the routing protocol acts on its notice: here that is the difference between ${n(on.lostPackets)} and ${n(off.lostPackets)} packets lost. That is also why routing protocols can keep slow, cheap hellos while BFD does the fast checking.`,
      ja: `BFD は検出するだけで、経路を切り替えはしません。その速さが役に立つのは、ルーティングプロトコルが通知に従って動くからです。この例では、失われるパケットが ${n(on.lostPackets)} 個で済むか ${n(off.lostPackets)} 個になるかの違いです。だからこそ、ルーティングプロトコルは遅くて軽い hello のままにして、速い確認を BFD に任せられます。`,
    },
  };
}
