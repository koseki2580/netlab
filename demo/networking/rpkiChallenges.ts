/**
 * The RPKI lesson's challenges (REQ-449): goals reached with the forwarding
 * card (import policy and destination) and the maxLength slider. Every
 * `reached` and every prefix, state and AS in `why` comes from `validate` and
 * `forward` in rpki.ts.
 *
 * RFC 6811 §2: a route covered by a ROA is Valid only if one covering ROA
 * matches both its origin AS and its length (≤ maxLength); otherwise it is
 * Invalid. RFC 6811 §5 / RFC 8481: operators may drop Invalid and keep
 * NotFound. Forwarding then uses the longest matching prefix (RFC 1812 §5.2.4.3).
 * RFC 9319 §4: a ROA should allow only the more-specifics really announced.
 */
import type { Challenge } from '../components/LessonChallenges';
import {
  COMPETING,
  ROAS,
  forward,
  parsePrefix,
  validate,
  type Announcement,
  type Policy,
} from './rpki';

export interface RpkiExplore {
  readonly policy: Policy;
  readonly destination: string;
  /** The maxLength set on the second ROA (198.51.100.0/22) by the slider. */
  readonly maxLength: number;
}

/** The lower half of 192.0.2.0/24, which the other origin's /25 covers. */
export const LOWER_HALF = '192.0.2.10';
/** The upper half, which only the holder's /24 covers. */
export const UPPER_HALF = '192.0.2.200';

const ROA = ROAS[1]!;
const holderOrigin = ROAS[0]!.originAs;
const probe = (length: number): Announcement => ({
  id: `probe-${length}`,
  prefix: `${ROA.prefix.split('/')[0]}/${length}`,
  originAs: ROA.originAs,
});

/** The dotted form of a 32-bit address. */
const dotted = (address: number) =>
  [24, 16, 8, 0].map((shift) => (address >>> shift) & 0xff).join('.');

export function rpkiChallenges(state: RpkiExplore): Challenge[] {
  const shown = forward(COMPETING, ROAS, state.destination, state.policy);
  const chosen = shown.chosen;
  const toHolder = chosen?.originAs === holderOrigin;
  const other = COMPETING.find((a) => a.originAs !== holderOrigin)!;
  const otherResult = validate(other, ROAS);
  const otherPrefix = parsePrefix(other.prefix);
  const otherFirst = dotted(otherPrefix.address);
  const otherLast = dotted(otherPrefix.address + 2 ** (32 - otherPrefix.length) - 1);
  const loose = [ROAS[0]!, { ...ROA, maxLength: state.maxLength }];
  const p25 = validate(probe(25), loose);
  const p26 = validate(probe(26), loose);

  return [
    {
      id: 'lower-half-to-holder',
      goal: {
        en: `Make packets to ${LOWER_HALF} follow the holder’s route to AS${holderOrigin}. Keep the destination at ${LOWER_HALF}.`,
        ja: `${LOWER_HALF} 宛てのパケットが、持ち主の AS${holderOrigin} への経路に従うようにしてください。宛先は ${LOWER_HALF} のままにします。`,
      },
      hint: {
        en: `Forwarding always prefers the longer prefix that contains the destination. What would have to happen to the /${otherPrefix.length} before the router looks it up?`,
        ja: `転送では、宛先を含むより長いプレフィックスがいつも優先されます。ルータが経路を引く前に、/${otherPrefix.length} がどうなっている必要があるでしょうか？`,
      },
      reached: state.destination === LOWER_HALF && toHolder,
      why: {
        en: `${other.prefix} from AS${other.originAs} is ${otherResult.state}: the ROA for ${ROAS[0]!.prefix} covers it but allows only AS${holderOrigin} up to /${ROAS[0]!.maxLength}. Dropping Invalid removes it before forwarding, so the longest prefix left that contains ${LOWER_HALF} is ${chosen?.prefix ?? ''} (${chosen?.state ?? ''}), towards AS${chosen?.originAs ?? ''}. The router keeps ${shown.installed.length} of ${COMPETING.length} routes.`,
        ja: `AS${other.originAs} からの ${other.prefix} は ${otherResult.state} です。${ROAS[0]!.prefix} の ROA にカバーされていますが、認められているのは AS${holderOrigin} の /${ROAS[0]!.maxLength} までだけです。Invalid を捨てると転送の前にこの経路が消えるので、${LOWER_HALF} を含む残りの最長のプレフィックスは ${chosen?.prefix ?? ''}（${chosen?.state ?? ''}）になり、AS${chosen?.originAs ?? ''} へ向かいます。ルータに残る経路は ${COMPETING.length} 本中 ${shown.installed.length} 本です。`,
      },
    },
    {
      id: 'holder-without-rov',
      goal: {
        en: `Leave ROV off (accept everything) and make packets follow the holder’s route to AS${holderOrigin}.`,
        ja: `ROV はなし（すべて受け入れる）のままで、パケットが持ち主の AS${holderOrigin} への経路に従うようにしてください。`,
      },
      hint: {
        en: `A /${otherPrefix.length} covers only part of the /24. Which addresses does it not contain?`,
        ja: `/${otherPrefix.length} がカバーするのは /24 の一部だけです。どのアドレスが含まれないでしょうか？`,
      },
      reached: state.policy === 'accept-all' && toHolder,
      why: {
        en: `${other.prefix} covers only ${otherFirst}–${otherLast}, so ${state.destination} is not inside it, and the only route containing ${state.destination} is the holder’s ${chosen?.prefix ?? ''}. Both routes are in the table; longest prefix match simply has nothing longer to pick. ROV is what protects the lower half, not the upper.`,
        ja: `${other.prefix} がカバーするのは ${otherFirst}〜${otherLast} だけなので、${state.destination} はその中にありません。${state.destination} を含む経路は持ち主の ${chosen?.prefix ?? ''} だけです。テーブルには両方の経路がありますが、最長一致で選べるより長い経路がないだけです。ROV が守っているのは前半で、後半ではありません。`,
      },
    },
    {
      id: 'exact-maxlength',
      goal: {
        en: `Set the maxLength of the ${ROA.prefix} ROA so that AS${ROA.originAs}’s /25 is Valid while its /26 stays Invalid.`,
        ja: `${ROA.prefix} の ROA の maxLength を決めて、AS${ROA.originAs} の /25 は Valid、/26 は Invalid のままにしてください。`,
      },
      hint: {
        en: 'maxLength is the longest prefix length the ROA allows. Which lengths does each setting let through?',
        ja: 'maxLength は、ROA が認める最も長いプレフィックス長です。設定ごとに、どの長さまでが通るでしょうか？',
      },
      reached: p25.state === 'Valid' && p26.state === 'Invalid',
      why: {
        en: `With maxLength /${state.maxLength}, a /25 from AS${ROA.originAs} matches the ROA in origin and length (25 ≤ ${state.maxLength}): ${p25.state}. A /26 is longer than /${state.maxLength}, so it is ${p26.state}, though its origin is right. Allowing only the lengths really announced is what RFC 9319 advises: a longer maxLength would also make a /26 Valid that nobody announces.`,
        ja: `maxLength が /${state.maxLength} なら、AS${ROA.originAs} の /25 はオリジンも長さ（25 ≤ ${state.maxLength}）も ROA に合うので ${p25.state} です。/26 は /${state.maxLength} より長いので、オリジンが正しくても ${p26.state} です。実際に広告する長さだけを認めるのが RFC 9319 の勧めです。maxLength をもっと長くすると、だれも広告していない /26 まで Valid になってしまいます。`,
      },
    },
  ];
}
