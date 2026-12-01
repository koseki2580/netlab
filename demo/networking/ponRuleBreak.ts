/**
 * "What if a rule broke?" for the PON lesson (REQ-451): an ONU transmits
 * upstream only inside the allocation the OLT grants it in the bandwidth map
 * (BWmap) carried in each downstream frame, a start time and a size (ITU-T
 * G.9807.1 Annex C, the XGS-PON TC layer, upstream bandwidth allocation). The
 * ONUs cannot hear each other, so without grants they send whenever they have
 * data and their bursts overlap at the splitter; overlapping light is lost.
 *
 * Simplified: without grants every ONU starts its burst at the start of each
 * 125 µs frame and sends for as long as its own data needs (at most the whole
 * frame); only the part of a burst no other burst overlaps gets through. The
 * ranging that aligns the ONUs' bursts at the OLT is left out.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { FRAME_US, TECHS, dbaGrants } from './pon';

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

/** The demands the question asks about: the upstream view's default, Mb/s. */
export const RULE_BREAK_DEMANDS: readonly number[] = [8000, 500, 4000, 6000];

export interface Burst {
  readonly onu: number;
  readonly demandMbps: number;
  readonly startUs: number;
  readonly endUs: number;
  /** What reaches the OLT intact, Mb/s. */
  readonly deliveredMbps: number;
}

const round = (value: number) => Math.round(value * 100) / 100;

/** One XGS-PON upstream frame: with the OLT's grants, or with every ONU sending at once. */
export function upstream(demandsMbps: readonly number[], granted: boolean): readonly Burst[] {
  if (granted)
    return dbaGrants('xgspon', demandsMbps).map((g) => ({
      onu: g.onu,
      demandMbps: g.demandMbps,
      startUs: g.startUs,
      endUs: g.endUs,
      deliveredMbps: g.grantMbps,
    }));
  const capacity = TECHS.xgspon.upMbps;
  const ends = demandsMbps.map((d) => Math.min(1, d / capacity) * FRAME_US);
  return demandsMbps.map((demand, i) => {
    // Every burst starts at 0 µs, so the others cover [0, the latest other end].
    const othersEnd = Math.max(0, ...ends.filter((_, j) => j !== i));
    const clearUs = Math.max(0, ends[i]! - othersEnd);
    return {
      onu: i + 1,
      demandMbps: demand,
      startUs: 0,
      endUs: round(ends[i]!),
      deliveredMbps: round((clearUs / FRAME_US) * capacity),
    };
  });
}

export function totalMbps(bursts: readonly Burst[]): number {
  return round(bursts.reduce((sum, b) => sum + b.deliveredMbps, 0));
}

/** The time in the frame where two or more bursts overlap, µs (none with grants). */
export function collisionUs(
  bursts: readonly Burst[],
): { readonly startUs: number; readonly endUs: number } | null {
  const ends = bursts
    .filter((b) => b.endUs > b.startUs)
    .map((b) => b.endUs)
    .sort((a, b) => b - a);
  if (ends.length < 2 || bursts.some((b) => b.startUs !== 0)) return null;
  return { startUs: 0, endUs: ends[1]! };
}

const gbps = (mbps: number) => `${(mbps / 1000).toFixed(2)} Gb/s`;
const rate = (mbps: number) => (mbps >= 1000 ? gbps(mbps) : `${mbps.toFixed(0)} Mb/s`);
const us = (value: number) => `${(Math.round(value * 10) / 10).toFixed(1)} µs`;

export function ponRuleBreak(): RuleBreakSpec {
  const demands = RULE_BREAK_DEMANDS;
  const on = upstream(demands, true);
  const off = upstream(demands, false);
  const onTotal = totalMbps(on);
  const offTotal = totalMbps(off);
  const asked = demands.reduce((sum, d) => sum + d, 0);
  const answer = offTotal > onTotal ? 'more' : offTotal === onTotal ? 'same' : 'collide';
  const winner = off.find((b) => b.deliveredMbps > 0);
  const losers = off.filter((b) => b.deliveredMbps === 0).map((b) => `ONU${b.onu}`);
  const clash = collisionUs(off)!;
  const lastEnd = Math.max(...off.map((b) => b.endUs));
  const small = on.reduce((a, b) => (b.demandMbps < a.demandMbps ? b : a));
  const big = on.find((b) => b.onu !== small.onu)!;
  const list = demands.map(rate);
  return {
    id: 'pon-grants',
    rule: {
      en: 'Each ONU sends upstream only inside the slot the OLT grants it in the bandwidth map of each downstream frame: a start time and a length (ITU-T G.9807.1).',
      ja: '各 ONU は、下りフレームごとの帯域マップで OLT から割り当てられた枠（開始時刻と長さ）の中でだけ上りを送ります（ITU-T G.9807.1）。',
    },
    question: {
      en: `In the upstream view, four ONUs want ${list.join(', ')}. Suppose they ignored the OLT’s grants: each starts sending at the start of every ${FRAME_US} µs frame, for as long as its own data needs. How much of the upstream would get through?`,
      ja: `上りの図で、4 台の ONU が ${list.join('、')} を求めています。もし ONU が OLT の割り当てを無視して、${FRAME_US} µs のフレームが始まるたびにそれぞれ自分のデータに必要なだけ送り始めたら、上りはどれだけ届くでしょう？`,
    },
    options: [
      {
        id: 'more',
        label: {
          en: 'More than with grants: nothing holds the ONUs back.',
          ja: '割り当てがあるときより多く届く。ONU を抑えるものがないから。',
        },
      },
      {
        id: 'same',
        label: {
          en: 'The same: the OLT’s receiver sorts the bursts out as they arrive.',
          ja: '同じだけ届く。OLT の受信器が届いた順に振り分けるから。',
        },
      },
      {
        id: 'collide',
        label: {
          en: 'Far less: where bursts overlap, the light mixes and is lost.',
          ja: 'ずっと少なくなる。重なったところで光が混ざって失われるから。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With grants, the bursts follow one another and ${gbps(onTotal)} gets through: ONU${small.onu} gets its ${rate(small.deliveredMbps)} and the others ${gbps(big.deliveredMbps)} each.`,
      ja: `割り当てがあると、バーストは順番に並び、${gbps(onTotal)} が届きます。ONU${small.onu} は求めた ${rate(small.deliveredMbps)} を、ほかはそれぞれ ${gbps(big.deliveredMbps)} を受け取ります。`,
    },
    withoutRule: {
      en: `Without them, all four bursts start at 0 µs and overlap. Only ONU${winner?.onu}’s burst from ${us(clash.endUs)} to ${us(lastEnd)} is clear, so ${gbps(offTotal)} gets through in all; ${losers.join(', ')} get nothing through, and the last ${us(FRAME_US - lastEnd)} of the frame goes unused.`,
      ja: `割り当てがないと、4 つのバーストがどれも 0 µs に始まって重なります。重ならずに届くのは ONU${winner?.onu} の ${us(clash.endUs)} から ${us(lastEnd)} までだけで、全体で ${gbps(offTotal)} しか届きません。${losers.join('、')} は 1 ビットも届かず、フレームの最後の ${us(FRAME_US - lastEnd)} は使われずに空きます。`,
    },
    protects: {
      en: `The ONUs cannot hear one another, so only the OLT can keep their bursts apart. Its grants turn ${gbps(asked)} of demand into ${gbps(onTotal)} of clean upstream instead of ${gbps(offTotal)}, and keep a small sender (ONU${small.onu}’s ${rate(small.demandMbps)}) from being drowned by the big ones.`,
      ja: `ONU どうしはお互いの送信を聞けないので、バーストを分けられるのは OLT だけです。OLT の割り当てがあるから、合計 ${gbps(asked)} の要求から ${gbps(offTotal)} ではなく ${gbps(onTotal)} がきれいに届き、小さな送信（ONU${small.onu} の ${rate(small.demandMbps)}）が大きな送信にかき消されずにすみます。`,
    },
  };
}
