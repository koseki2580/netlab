/**
 * "What if a rule broke?" for the streaming-telemetry lesson (REQ-451): an
 * interface faster than 20 Mbit/s MUST keep 64-bit octet counters (RFC 2863
 * §3.1.6; 650 Mbit/s is where the packet counters must be 64 bits too; OpenConfig's in-octets is a counter64). With that rule off the
 * 1 Gbit/s link's counter is 32 bits and wraps at 2^32 bytes. A monitor
 * allows for one wrap between two readings, so readings taken often stay
 * right, while the five-minute poll, between which the counter wraps more
 * than once, reads far too low.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { CAPACITY_BYTES_PER_S, POLL_S, SAMPLE_S, loadAt, peak, readings } from './telemetry';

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

export interface CounterResult {
  /** The five-minute poll's readings, %. */
  readonly poll: readonly number[];
  /** The 10-second stream's busiest reading, %. */
  readonly streamPeak: number;
  /** 10-second readings that differ from the 64-bit counter's. */
  readonly streamWrong: number;
}

export function counterResult(counterBits: 32 | 64): CounterResult {
  const truth = readings(SAMPLE_S);
  const stream = readings(SAMPLE_S, counterBits);
  return {
    poll: readings(POLL_S, counterBits).map((r) => r.utilPct),
    streamPeak: peak(stream),
    streamWrong: stream.filter((r, i) => r.utilPct !== truth[i]!.utilPct).length,
  };
}

/** Seconds a 32-bit octet counter takes to wrap at a given load (0–1). */
export const wrapSeconds = (load: number) => 2 ** 32 / (load * CAPACITY_BYTES_PER_S);

export function telemetryRuleBreak(): RuleBreakSpec {
  const on = counterResult(64);
  const off = counterResult(32);
  const pollWrong = off.poll.some((pct, i) => pct !== on.poll[i]);
  const answer =
    pollWrong && off.streamWrong === 0
      ? 'poll-low'
      : pollWrong
        ? 'both-wrong'
        : off.streamWrong > 0
          ? 'stream-wrong'
          : 'nothing';
  const steady = Math.round(wrapSeconds(loadAt(0)));
  const full = Math.round(wrapSeconds(1) * 10) / 10;
  const pct = (values: readonly number[]) => values.map((v) => `${v} %`).join(', ');
  const pctJa = (values: readonly number[]) => values.map((v) => `${v} %`).join('、');
  return {
    id: 'telemetry-64-bit-counter',
    rule: {
      en: 'An interface faster than 20 Mbit/s keeps a 64-bit octet counter (RFC 2863 §3.1.6; OpenConfig’s in-octets is a counter64).',
      ja: '20 Mbit/s より速いインターフェースは、64 ビットのオクテットカウンタを持ちます（RFC 2863 §3.1.6。OpenConfig の in-octets も counter64 です）。',
    },
    question: {
      en: 'Suppose this 1 Gbit/s link counted its bytes in a 32-bit counter, which goes back to 0 after 4,294,967,295. Both monitors allow for the counter going round once between two readings. What happens to the two graphs?',
      ja: 'この 1 Gbit/s の回線が、バイト数を 32 ビットのカウンタで数えていたとします。4,294,967,295 の次は 0 に戻ります。どちらの監視も、2 回の読み取りの間にカウンタが 1 周することは考慮します。2 つのグラフはどうなるでしょう？',
    },
    options: [
      {
        id: 'nothing',
        label: {
          en: 'Nothing: utilisation comes from the difference between two readings, so the counter’s size does not matter.',
          ja: '何も変わらない。使用率は 2 回の読み取りの差から出すので、カウンタの大きさは関係ない。',
        },
      },
      {
        id: 'stuck-full',
        label: {
          en: 'The counter stops at its top, and both graphs read 100 % from then on.',
          ja: 'カウンタが上限で止まり、それ以降はどちらのグラフも 100 % になる。',
        },
      },
      {
        id: 'poll-low',
        label: {
          en: 'The five-minute poll reads far too low; the ten-second stream stays right.',
          ja: '5 分ごとの値は低すぎる値になる。10 秒ごとのストリームは正しいまま。',
        },
      },
      {
        id: 'both-wrong',
        label: {
          en: 'Both graphs go wrong, the ten-second one most, because it reads the counter most often.',
          ja: 'どちらのグラフもおかしくなる。カウンタを一番よく読む 10 秒ごとの方がひどい。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With a 64-bit counter the five-minute poll reads ${pct(on.poll)}, and the ten-second stream peaks at ${on.streamPeak} %.`,
      ja: `64 ビットのカウンタなら、5 分ごとの値は ${pctJa(on.poll)} で、10 秒ごとのストリームは最大 ${on.streamPeak} % です。`,
    },
    withoutRule: {
      en: `With a 32-bit counter the poll reads ${pct(off.poll)}. At the steady 15 % the counter goes round every ${steady} s, and at full speed every ${full} s, so in five minutes it wraps more than once and the poll counts only the remainder past the last wrap. The stream peaks at ${off.streamPeak} % with ${off.streamWrong} wrong readings: ten seconds is too short for even a full link to wrap twice.`,
      ja: `32 ビットのカウンタだと、5 分ごとの値は ${pctJa(off.poll)} になります。いつもの 15 % ならカウンタは ${steady} 秒で 1 周し、全速なら ${full} 秒で 1 周します。5 分の間に 2 周以上するので、5 分ごとの監視には最後の 1 周の余りしか見えません。ストリームは最大 ${off.streamPeak} % で、まちがった値は ${off.streamWrong} 個です。10 秒では、全速でも 2 周できないからです。`,
    },
    protects: {
      en: `A difference of two counter readings is right only if the counter cannot go round more than once between them. A 64-bit counter at 1 Gbit/s takes thousands of years to wrap, so any interval works; a 32-bit one wraps in ${full} s at full speed, and the five-minute poll shows a busiest reading of ${Math.max(...off.poll)} % instead of ${Math.max(...on.poll)} % — no error, just a quietly wrong graph. That is why RFC 2863 requires 64-bit octet counters on every interface faster than 20 Mbit/s.`,
      ja: `2 回の読み取りの差が正しいのは、その間にカウンタが 2 周以上しないときだけです。64 ビットなら 1 Gbit/s でも 1 周に何千年もかかるので、どんな間隔でもかまいません。32 ビットは全速なら ${full} 秒で 1 周し、5 分ごとの監視の最大値は ${Math.max(...on.poll)} % ではなく ${Math.max(...off.poll)} % になります。エラーは何も出ず、グラフが黙って間違うだけです。だから RFC 2863 は、20 Mbit/s より速いすべてのインターフェースに 64 ビットのオクテットカウンタを求めています。`,
    },
  };
}
