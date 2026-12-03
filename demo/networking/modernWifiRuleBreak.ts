/**
 * "What if a rule broke?" for the modern Wi-Fi lesson (REQ-451): the cost
 * every 802.11 transmission pays around its data. Under the DCF/EDCA a
 * station waits for an idle channel (IFS) plus a random backoff, sends a
 * preamble, and the receiver acknowledges each frame (IEEE 802.11-2020 §10.3,
 * §10.22). With that cost set to zero, OFDMA has nothing left to share, and
 * doubling the rate wins; OFDMA is even slower than one at a time, because
 * small resource units carry fewer data subcarriers.
 */
import type { Bilingual } from '../components/LessonChallenges';
import {
  AIRTIME_MODES,
  MAX_RUS,
  OVERHEAD_US,
  RU_SPLITS,
  airtime,
  type Airtime,
  type AirtimeMode,
} from './modernWifi';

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

/** The lesson's classroom: 30 phones, one 200-byte packet each. */
export const RULE_BREAK_CLIENTS = 30;
export const RULE_BREAK_BYTES = 200;

export type Airtimes = Record<AirtimeMode, Airtime>;

/** Airtime of each mode for the classroom, with the per-transmission cost or without it. */
export function airtimes(overhead: boolean): Airtimes {
  return Object.fromEntries(
    AIRTIME_MODES.map((mode) => [
      mode,
      airtime(mode, RULE_BREAK_CLIENTS, RULE_BREAK_BYTES, overhead ? OVERHEAD_US : 0),
    ]),
  ) as Airtimes;
}

const fastest = (results: Airtimes): AirtimeMode =>
  AIRTIME_MODES.reduce((best, mode) =>
    results[mode].totalUs < results[best].totalUs ? mode : best,
  );

export function modernWifiRuleBreak(): RuleBreakSpec {
  const on = airtimes(true);
  const off = airtimes(false);
  const answer = fastest(off);
  const perPhone = (on.ofdma.overheadUs / RULE_BREAK_CLIENTS).toFixed(1);
  const full = RU_SPLITS.find((split) => split.rus === 1)!;
  const smallest = RU_SPLITS.find((split) => split.rus === MAX_RUS)!;
  const lastGroup = RULE_BREAK_CLIENTS % MAX_RUS;
  const lastSplit = RU_SPLITS.find((split) => split.rus >= lastGroup)!;
  const tonesEn = `${MAX_RUS} small RUs carry ${MAX_RUS} × ${smallest.dataTones} = ${MAX_RUS * smallest.dataTones} data subcarriers where one full channel carries ${full.dataTones}`;
  const tonesJa = `小さな RU ${MAX_RUS} 個で運べるデータサブキャリアは ${MAX_RUS} × ${smallest.dataTones} = ${MAX_RUS * smallest.dataTones} 本で、チャネル全体の ${full.dataTones} 本より少なく`;
  return {
    id: 'modern-wifi-per-transmission-cost',
    rule: {
      en: `Under the 802.11 DCF/EDCA rules a transmission costs time beyond its data: the station waits for the channel to go idle (IFS) plus a random backoff, the frame starts with a preamble, and the receiver answers with an acknowledgement. In this lesson that costs ${OVERHEAD_US} µs per transmission, whatever it carries.`,
      ja: `802.11 の DCF/EDCA の規則では、送信にはデータ以外の時間がかかります。端末はチャネルが空くのを待ち（IFS）、さらにランダムなバックオフを待ち、フレームはプリアンブルで始まり、受け手は ACK を返します。このレッスンでは、何を運ぶかにかかわらず送信 1 回につき ${OVERHEAD_US} µs かかるとしています。`,
    },
    question: {
      en: `What if a transmission cost nothing beyond its data: a station could send the moment it has data, with no waiting, no backoff, no preamble and no acknowledgement? For the ${RULE_BREAK_CLIENTS} phones with one ${RULE_BREAK_BYTES}-byte packet each, which way would then use the least airtime?`,
      ja: `送信にデータ以外の代償がまったくかからないとしたら、どうでしょう。端末はデータができた瞬間に、待ち時間もバックオフもプリアンブルも ACK もなしで送れます。${RULE_BREAK_CLIENTS} 台の電話にそれぞれ ${RULE_BREAK_BYTES} バイトのパケットを 1 つずつ送るとき、電波の時間がいちばん短くなるのはどの方法でしょう？`,
    },
    options: [
      {
        id: 'ofdma',
        label: {
          en: 'OFDMA, still by far: it uses the channel more efficiently in any case.',
          ja: 'OFDMA が今と同じく大差で速い。どんな場合でもチャネルを効率よく使うから。',
        },
      },
      {
        id: 'faster',
        label: {
          en: 'One phone at a time at twice the data rate.',
          ja: '1 台ずつのまま、データレートを 2 倍にする方法。',
        },
      },
      {
        id: 'single',
        label: {
          en: 'One phone at a time at the normal rate: with no cost per transmission, all ways come out the same, and it is the simplest.',
          ja: '通常のレートで 1 台ずつ送る方法。送信ごとの代償がなければどれも同じになり、いちばん単純だから。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With the ${OVERHEAD_US} µs cost, one at a time takes ${on.single.totalUs} µs, of which ${on.single.overheadUs} µs is overhead; twice the rate gives ${on.faster.totalUs} µs; OFDMA gives ${on.ofdma.totalUs} µs, because it pays the cost ${on.ofdma.transmissions} times instead of ${on.single.transmissions}.`,
      ja: `${OVERHEAD_US} µs の代償があると、1 台ずつでは ${on.single.totalUs} µs で、そのうち ${on.single.overheadUs} µs がオーバーヘッドです。レート 2 倍では ${on.faster.totalUs} µs、OFDMA では ${on.ofdma.totalUs} µs です。OFDMA は代償を払う回数が ${on.single.transmissions} 回から ${on.ofdma.transmissions} 回に減るからです。`,
    },
    withoutRule: {
      en: `Without it, only the data is left: one at a time takes ${off.single.totalUs} µs, twice the rate ${off.faster.totalUs} µs, and OFDMA ${off.ofdma.totalUs} µs, now the slowest of the three: ${tonesEn}, and the last ${lastGroup} phones use a split of ${lastSplit.rus} RUs with ${lastSplit.rus - lastGroup} left empty.`,
      ja: `代償がなければ、残るのはデータだけです。1 台ずつでは ${off.single.totalUs} µs、レート 2 倍では ${off.faster.totalUs} µs、OFDMA は ${off.ofdma.totalUs} µs で、3 つの中でいちばん遅くなります。${tonesJa}、最後の ${lastGroup} 台は ${lastSplit.rus} 分割の RU を使って ${lastSplit.rus - lastGroup} 個が空くからです。`,
    },
    protects: {
      en: `The waiting and backoff keep stations from talking over each other, and the acknowledgement tells the sender its frame arrived; neither can be skipped on a shared radio channel. That fixed cost is exactly what OFDMA attacks: it does not make the channel faster, it shares one transmission's cost among up to ${MAX_RUS} phones, about ${perPhone} µs per phone here instead of ${OVERHEAD_US} µs. Where the cost is small next to the data, as with big packets, a faster rate helps more.`,
      ja: `待ち時間とバックオフは端末どうしの送信が重ならないようにし、ACK はフレームが届いたことを送り手に知らせます。共有された無線チャネルでは、どちらも省けません。OFDMA が削っているのは、まさにこの決まった代償です。チャネルを速くするのではなく、1 回の送信の代償を最大 ${MAX_RUS} 台で分け合い、ここでは 1 台あたり ${OVERHEAD_US} µs が約 ${perPhone} µs になります。大きなパケットのように代償がデータに比べて小さいときは、レートを上げるほうが効きます。`,
    },
  };
}
