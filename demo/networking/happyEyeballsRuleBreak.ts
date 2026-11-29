/**
 * "What if a rule broke?" for the Happy Eyeballs lesson (REQ-451): the client
 * starts IPv4 only after the Connection Attempt Delay, and only if IPv6 has
 * not connected by then (RFC 8305 §5; RFC 6555 §4.1 explains why the two are
 * not simply started together). With that rule off, both start at once.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { ATTEMPT_DELAY_MS, RTT, connectionAttempts, happyEyeballs } from './happyEyeballs';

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

/** The question's network: IPv6 works ('v6-ok'). */
export function workingV6(delay: boolean) {
  const delayMs = delay ? ATTEMPT_DELAY_MS : 0;
  return {
    outcome: happyEyeballs('v6-ok', delayMs),
    attempts: connectionAttempts('v6-ok', delayMs),
  };
}

export function happyEyeballsRuleBreak(): RuleBreakSpec {
  const on = workingV6(true);
  const off = workingV6(false);
  const { v6, v4 } = RTT['v6-ok'];
  const broken = happyEyeballs('v6-broken', 0);
  const answer =
    off.outcome.family !== on.outcome.family
      ? 'v4-wins'
      : off.attempts > on.attempts
        ? 'double'
        : off.outcome.connectedMs < on.outcome.connectedMs
          ? 'faster'
          : 'fails';
  return {
    id: 'happy-eyeballs',
    rule: {
      en: `The client starts IPv4 only if IPv6 has not connected within the Connection Attempt Delay, ${ATTEMPT_DELAY_MS} ms (RFC 8305 §5).`,
      ja: `クライアントが IPv4 を始めるのは、Connection Attempt Delay（${ATTEMPT_DELAY_MS} ms）以内に IPv6 がつながらなかったときだけです（RFC 8305 §5）。`,
    },
    question: {
      en: `On a network where IPv6 works (round trip ${v6} ms, IPv4 ${v4} ms), what if the client started IPv6 and IPv4 at the same moment, with no delay?`,
      ja: `IPv6 が使えるネットワーク（往復は IPv6 ${v6} ms、IPv4 ${v4} ms）で、クライアントが待たずに IPv6 と IPv4 を同時に始めたらどうなるでしょう？`,
    },
    options: [
      {
        id: 'v4-wins',
        label: {
          en: 'IPv4 wins the race and IPv6 is hardly used',
          ja: 'IPv4 が競争に勝ち、IPv6 はほとんど使われない',
        },
      },
      {
        id: 'double',
        label: {
          en: 'It still connects over IPv6 just as fast, but opens a spare IPv4 connection every time',
          ja: '同じ速さで IPv6 でつながるが、毎回 IPv4 の接続を余分に開く',
        },
      },
      {
        id: 'faster',
        label: {
          en: 'It connects noticeably sooner than with the delay',
          ja: '待つ場合より目に見えて早くつながる',
        },
      },
      {
        id: 'fails',
        label: {
          en: 'The two attempts collide and the connection fails',
          ja: '2 つの試行がぶつかり、接続に失敗する',
        },
      },
    ],
    answer,
    withRule: {
      en: `With the ${ATTEMPT_DELAY_MS} ms delay: ${on.outcome.family} at ${on.outcome.connectedMs} ms, ${on.attempts} connection attempt.`,
      ja: `${ATTEMPT_DELAY_MS} ms 待つ場合：${on.outcome.connectedMs} ms で ${on.outcome.family} につながり、接続の試行は ${on.attempts} 回です。`,
    },
    withoutRule: {
      en: `With no delay: still ${off.outcome.family} at ${off.outcome.connectedMs} ms, but ${off.attempts} connection attempts: the IPv4 one reaches the server and is thrown away. It helps only where IPv6 is broken or slow: there IPv4 connects at ${broken.connectedMs} ms instead of ${happyEyeballs('v6-broken').connectedMs} ms.`,
      ja: `待たない場合：同じく ${off.outcome.connectedMs} ms で ${off.outcome.family} につながりますが、接続の試行は ${off.attempts} 回です。IPv4 の分はサーバーまで届いてから捨てられます。得をするのは IPv6 が壊れているか遅いときだけで、そのときは IPv4 で ${happyEyeballs('v6-broken').connectedMs} ms ではなく ${broken.connectedMs} ms でつながります。`,
    },
    protects: {
      en: `The delay costs ${ATTEMPT_DELAY_MS} ms only when IPv6 is broken or slow. Without it, every connection on a working dual-stack network is opened ${off.attempts} times instead of ${on.attempts}: servers, firewalls and NATs carry twice the connection state, and IPv6 wins only by being faster, not because it is preferred.`,
      ja: `待つことで損をするのは、IPv6 が壊れているか遅いときの ${ATTEMPT_DELAY_MS} ms だけです。待たなければ、正常なデュアルスタックのネットワークでも接続は毎回 ${on.attempts} 回ではなく ${off.attempts} 回開かれます。サーバーやファイアウォール、NAT が抱える接続の状態は 2 倍になり、IPv6 が選ばれるのも優先されるからではなく、たまたま速いからにすぎなくなります。`,
    },
  };
}
