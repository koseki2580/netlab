/**
 * "What if a rule broke?" for the L4S lesson (REQ-451): an L4S sender MUST
 * respond to a loss like a classic one, by halving its window (RFC 9331 §4.3).
 * The realistic case: the bottleneck is an ordinary router that does not mark
 * ECN. With that rule off, the sender listens to marks only, none ever come,
 * and its window keeps growing while the drops pile up.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { CAPACITY, simulate, type Outcome } from './l4s';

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

/** The question's buffer, packets, at a bottleneck that does not mark ECN. */
export const RULE_BREAK_BUFFER = 10;

/** The L4S run behind the small, non-marking bottleneck, with the sender responding to loss or not. */
export function smallBuffer(respondToLoss: boolean): Outcome {
  return simulate('l4s', RULE_BREAK_BUFFER, respondToLoss, false);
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
      en: 'When a packet is lost, an L4S sender must back off the way a classic sender such as Reno does; here it halves its window (RFC 9331 §4.3). Marks alone set its pace only while nothing is dropped.',
      ja: 'パケットが失われたとき、L4S の送り手も Reno などの従来の送り手と同じように減速しなければなりません。ここではウィンドウを半分にします（RFC 9331 §4.3）。印だけで速さを決めるのは、何も捨てられていない間だけです。',
    },
    question: {
      en: `On this path the bottleneck is an ordinary router that does not mark ECN, with a buffer of only ${RULE_BREAK_BUFFER} packets. If the L4S sender ignored losses and reacted only to ECN marks, what would happen?`,
      ja: `この経路のボトルネックは ECN の印を付けない普通のルーターで、バッファは ${RULE_BREAK_BUFFER} パケットしかありません。L4S の送り手が損失を無視して ECN の印にだけ反応したら、どうなるでしょう？`,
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
      en: `Ignoring loss: ${off.drops.toLocaleString('en')} packets dropped over the same ${steadyRounds} round trips. No packet is marked, so nothing holds it back, and the window ends at ${lastWindow} packets for a line that carries ${CAPACITY}.`,
      ja: `損失を無視する場合：同じ ${steadyRounds} 往復で ${off.drops.toLocaleString('ja')} パケットが捨てられます。印が 1 つも付かないので送り手を抑えるものがなく、回線が運べるのは ${CAPACITY} パケットなのに、ウィンドウは最後に ${lastWindow} パケットまで増えます。`,
    },
    protects: {
      en: `Marks need a bottleneck that sets them, and many routers on the Internet do not. On such a path loss is the only signal left; ignoring it turns ${on.drops} drops into ${off.drops.toLocaleString('en')}, and every other flow on that link loses packets with it. Responding to loss keeps L4S safe on any path, including ones whose routers do not mark.`,
      ja: `印は、それを付けるボトルネックがあって初めて届きます。インターネットには印を付けないルーターも多くあります。そうした経路では、残る合図は損失だけです。それを無視すると捨てられるパケットは ${on.drops} から ${off.drops.toLocaleString('ja')} に増え、同じリンクのほかの通信も一緒にパケットを失います。損失に反応するので、L4S は印を付けないルーターの経路も含め、どの経路でも安全に使えます。`,
    },
  };
}
