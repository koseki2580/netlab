/**
 * The modern Wi-Fi lesson's challenges (REQ-449, estimates REQ-450): goals
 * reached with the lesson's phone-count, packet-size and country controls.
 * Every `reached` and every number in `why` comes from the model in
 * modernWifi.ts. A 20 MHz channel splits into at most nine 26-tone resource
 * units (IEEE 802.11ax-2021, 27.3.2.2), so one OFDMA transmission reaches at
 * most nine phones. The 6 GHz band is 5925–7125 MHz in the US (FCC 20-51) and
 * 5925–6425 MHz in Japan (MIC, 2022).
 */
import type { Challenge } from '../components/LessonChallenges';
import { MAX_RUS, OVERHEAD_US, PLANS, airtime, channelCount, type Region } from './modernWifi';

/** The phone-count slider. */
export const CLIENTS_RANGE = { min: 1, max: 60 } as const;

/** How many OFDMA transmissions the first challenge asks for. */
const TARGET_TRANSMISSIONS = 4;
/** The widest Wi-Fi 7 channel, MHz. */
const WIDEST_MHZ = 320;

export interface ModernWifiControls {
  readonly clients: number;
  readonly bytes: number;
  readonly region: Region;
}

const ofdmaTx = (clients: number) => airtime('ofdma', clients, 1).transmissions;
const fewestForTarget = (clients: number) =>
  ofdmaTx(clients) === TARGET_TRANSMISSIONS &&
  (clients === CLIENTS_RANGE.min || ofdmaTx(clients - 1) < TARGET_TRANSMISSIONS);

/** The phone count that reaches the first challenge, by the model: 28. */
export const FOURTH_TRANSMISSION_PHONES = (() => {
  for (let c = CLIENTS_RANGE.min; c <= CLIENTS_RANGE.max; c++) if (fewestForTarget(c)) return c;
  throw new Error('no phone count on the slider needs the fourth transmission');
})();

const block6 = (region: Region) => {
  const block = PLANS[region]['6'][0]!;
  return block.toMHz - block.fromMHz;
};

export function modernWifiChallenges(controls: ModernWifiControls): Challenge[] {
  const { clients, bytes, region } = controls;
  const tx = ofdmaTx(clients);
  const fewer = clients - 1;

  const single = airtime('single', clients, bytes);
  const faster = airtime('faster', clients, bytes);
  const ofdma = airtime('ofdma', clients, bytes);
  const byRate = single.totalUs - faster.totalUs;
  const byOfdma = single.totalUs - ofdma.totalUs;

  const widest = channelCount(region, '6', WIDEST_MHZ);
  const oneWidest = widest?.count === 1;
  const other: Region = region === 'us' ? 'jp' : 'us';
  const otherWidest = channelCount(other, '6', WIDEST_MHZ);
  const regionName = (r: Region) =>
    r === 'us' ? { en: 'the US', ja: '米国' } : { en: 'Japan', ja: '日本' };

  return [
    {
      id: 'fourth-transmission',
      goal: {
        en: `Find the fewest phones for which OFDMA needs a ${TARGET_TRANSMISSIONS}th transmission.`,
        ja: `OFDMA の送信が ${TARGET_TRANSMISSIONS} 回目まで必要になる、いちばん少ない台数を見つけてください。`,
      },
      hint: {
        en: 'How many phones can one OFDMA transmission on a 20 MHz channel reach at most?',
        ja: '20 MHz のチャネルで、1 回の OFDMA の送信は最大で何台に届けられるでしょう。',
      },
      reached: fewestForTarget(clients),
      why: {
        en: `One transmission reaches at most ${MAX_RUS} phones (nine 26-tone RUs), so ${clients} phones need ${tx} transmissions${fewer >= CLIENTS_RANGE.min ? ` and ${fewer} need ${ofdmaTx(fewer)}` : ''}. Each costs another ${OVERHEAD_US} µs of overhead.`,
        ja: `1 回の送信で届けられるのは最大 ${MAX_RUS} 台（26 トーンの RU が 9 個）なので、${clients} 台には ${tx} 回の送信が必要です${fewer >= CLIENTS_RANGE.min ? `（${fewer} 台なら ${ofdmaTx(fewer)} 回）` : ''}。1 回ごとに ${OVERHEAD_US} µs のオーバーヘッドが加わります。`,
      },
      // Tolerance 0: the slider moves one phone at a time, and the naive
      // 3 × 9 = 27 is the off-by-one this challenge is about.
      estimate: {
        unit: { en: 'phones', ja: '台' },
        value: FOURTH_TRANSMISSION_PHONES,
        tolerance: 0,
        question: {
          en: `First, estimate: at how many phones does OFDMA first need ${TARGET_TRANSMISSIONS} transmissions?`,
          ja: `まず予想：何台になると、OFDMA の送信が初めて ${TARGET_TRANSMISSIONS} 回必要になる？`,
        },
        gap: {
          en: `${TARGET_TRANSMISSIONS - 1} transmissions of ${MAX_RUS} phones carry ${(TARGET_TRANSMISSIONS - 1) * MAX_RUS} phones; the ${TARGET_TRANSMISSIONS}th is needed only for one more: ${FOURTH_TRANSMISSION_PHONES} phones.`,
          ja: `${MAX_RUS} 台ずつ ${TARGET_TRANSMISSIONS - 1} 回送れば ${(TARGET_TRANSMISSIONS - 1) * MAX_RUS} 台まで届きます。${TARGET_TRANSMISSIONS} 回目が要るのは、それより 1 台多い ${FOURTH_TRANSMISSION_PHONES} 台からです。`,
        },
      },
    },
    {
      id: 'rate-beats-ofdma',
      goal: {
        en: 'Make doubling the data rate save more airtime than OFDMA does.',
        ja: 'データレートを 2 倍にしたほうが、OFDMA より電波の使用時間を多く減らせる状況を作ってください。',
      },
      hint: {
        en: 'What does OFDMA actually save: the data time, or something that every transmission pays once?',
        ja: 'OFDMA が減らしているのは何でしょう。データの時間でしょうか、それとも送信 1 回ごとにかかるものでしょうか。',
      },
      reached: byRate > byOfdma,
      why: {
        en: `With ${clients} phone${clients === 1 ? '' : 's'} and ${bytes} B packets, twice the rate saves ${byRate} µs and OFDMA saves ${byOfdma} µs. OFDMA saves the ${OVERHEAD_US} µs overhead by sending to several phones at once; with nobody to group, it has nothing to save.`,
        ja: `${clients} 台、${bytes} B のパケットでは、レート 2 倍で ${byRate} µs、OFDMA で ${byOfdma} µs 減ります。OFDMA は何台かへまとめて送ることで ${OVERHEAD_US} µs のオーバーヘッドを減らします。まとめる相手がいなければ、減らせるものがありません。`,
      },
    },
    {
      id: 'one-widest',
      goal: {
        en: `Find a country where the 6 GHz band holds only one ${WIDEST_MHZ} MHz channel.`,
        ja: `6 GHz 帯に ${WIDEST_MHZ} MHz のチャネルが 1 つしか取れない国を見つけてください。`,
      },
      hint: {
        en: `How many MHz of 6 GHz spectrum does each country open to Wi-Fi, and how many ${WIDEST_MHZ} MHz pieces fit?`,
        ja: `それぞれの国は 6 GHz 帯を何 MHz 分 Wi-Fi に開放していて、そこに ${WIDEST_MHZ} MHz がいくつ入るでしょう。`,
      },
      reached: oneWidest,
      why: {
        en: `In ${regionName(region).en} the 6 GHz channel plan spans ${block6(region)} MHz, so ${widest?.count ?? 0} × ${WIDEST_MHZ} MHz fits. In ${regionName(other).en} it spans ${block6(other)} MHz: ${otherWidest?.count ?? 0}.`,
        ja: `${regionName(region).ja}では 6 GHz 帯のチャネル配置が ${block6(region)} MHz にわたるので、${WIDEST_MHZ} MHz は ${widest?.count ?? 0} 個入ります。${regionName(other).ja}では ${block6(other)} MHz で ${otherWidest?.count ?? 0} 個です。`,
      },
    },
  ];
}
