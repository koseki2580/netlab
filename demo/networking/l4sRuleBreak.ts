/**
 * "What if a rule broke?" for the L4S lesson (REQ-451): an L4S sender MUST
 * respond to a loss like a classic one, by halving its window (RFC 9331 §4.3).
 * With that rule off, a sender behind a buffer too small for its short queue
 * listens to marks only, and its window keeps growing while the drops pile up.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { CAPACITY, MARK_THRESHOLD, simulate, type Outcome } from './l4s';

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

/** The question's buffer, packets: too small even for L4S's short queue. */
export const RULE_BREAK_BUFFER = 10;

/** The L4S run behind the small buffer, with the sender responding to loss or not. */
export function smallBuffer(respondToLoss: boolean): Outcome {
  return simulate('l4s', RULE_BREAK_BUFFER, respondToLoss);
}

export function l4sRuleBreak(): RuleBreakSpec {
  const on = smallBuffer(true);
  const off = smallBuffer(false);
  const lastWindow = off.rounds[off.rounds.length - 1]!.window;
  const steadyRounds = off.rounds.length - 20;
  const answer =
    off.drops > 10 * Math.max(1, on.drops)
      ? 'drops-pile-up'
      : off.maxDelayMs > 2 * on.maxDelayMs
        ? 'delay'
        : 'nothing';
  return {
    id: 'l4s',
    rule: {
      en: 'When a packet is lost, an L4S sender halves its window, just as a classic sender does (RFC 9331 §4.3). Marks alone set its pace only while nothing is dropped.',
      ja: 'パケットが失われたとき、L4S の送り手も従来の送り手と同じくウィンドウを半分にします（RFC 9331 §4.3）。印だけで速さを決めるのは、何も捨てられていない間だけです。',
    },
    question: {
      en: `The L4S bottleneck has a buffer of only ${RULE_BREAK_BUFFER} packets. If the L4S sender ignored losses and reacted only to ECN marks, what would happen?`,
      ja: `L4S のボトルネックのバッファが ${RULE_BREAK_BUFFER} パケットしかありません。L4S の送り手が損失を無視して ECN の印にだけ反応したら、どうなるでしょう？`,
    },
    options: [
      {
        id: 'nothing',
        label: {
          en: 'Nothing much: the marks already slow it down',
          ja: 'ほとんど変わらない。印がもう送り手を遅くしている',
        },
      },
      {
        id: 'drops-pile-up',
        label: {
          en: 'Its window keeps growing and drops pile up, round after round',
          ja: 'ウィンドウが増え続け、毎回の往復で捨てられるパケットが積み上がる',
        },
      },
      {
        id: 'delay',
        label: {
          en: 'The queue grows and the delay reaches classic levels, but nothing is lost',
          ja: '待ち行列が伸びて遅延が従来並みになるが、何も失われない',
        },
      },
      {
        id: 'idle',
        label: {
          en: 'The line goes idle because the sender stops',
          ja: '送り手が止まり、回線が空いてしまう',
        },
      },
    ],
    answer,
    withRule: {
      en: `Halving on loss: ${on.drops} packets dropped over ${steadyRounds} round trips, line ${on.utilisationPct} % used, worst delay ${on.maxDelayMs} ms.`,
      ja: `損失で半分にする場合：${steadyRounds} 往復で捨てられたのは ${on.drops} パケット、回線の使用率は ${on.utilisationPct} %、最大遅延は ${on.maxDelayMs} ms です。`,
    },
    withoutRule: {
      en: `Ignoring loss: ${off.drops.toLocaleString('en')} packets dropped over the same ${steadyRounds} round trips. The marks cannot hold it back: the buffer caps the queue, so only ${RULE_BREAK_BUFFER - MARK_THRESHOLD} packets a round are marked, and the window ends at ${lastWindow} packets for a line that carries ${CAPACITY}.`,
      ja: `損失を無視する場合：同じ ${steadyRounds} 往復で ${off.drops.toLocaleString('ja')} パケットが捨てられます。待ち行列はバッファで頭打ちになるので印は 1 往復に ${RULE_BREAK_BUFFER - MARK_THRESHOLD} 個しか付かず、送り手を抑えられません。回線が運べるのは ${CAPACITY} パケットなのに、ウィンドウは最後に ${lastWindow} パケットまで増えます。`,
    },
    protects: {
      en: `Marks only work while the queue can grow past the marking threshold. Where it cannot, loss is the only signal left; ignoring it turns ${on.drops} drops into ${off.drops.toLocaleString('en')}, and every other flow on that link loses packets with it. Responding to loss keeps L4S safe on any path, including ones whose routers do not mark.`,
      ja: `印が効くのは、待ち行列が印を付けるしきい値を超えて伸びられる間だけです。伸びられないところでは、残る合図は損失だけです。それを無視すると捨てられるパケットは ${on.drops} から ${off.drops.toLocaleString('ja')} に増え、同じリンクのほかの通信も一緒にパケットを失います。損失に反応するので、L4S は印を付けないルーターの経路も含め、どの経路でも安全に使えます。`,
    },
  };
}
