/**
 * "What if a rule broke?" for the SD-WAN lesson (REQ-451): for each kind of
 * traffic, SD-WAN compares each link's measured latency, jitter and loss with
 * the limits that traffic's policy sets, and uses only a link that meets them.
 * MEF 70.1 (SD-WAN Service Attributes) describes this as an application flow
 * policy with a performance criterion; how often links are probed, how the
 * measurements are averaged and the limits themselves are vendor practice.
 * Without the check, every kind of traffic takes the cheapest link.
 */
import type { Bilingual } from '../components/LessonChallenges';
import {
  PERIODS,
  POLICIES,
  UPLINKS,
  choose,
  meets,
  misses,
  type AppPolicy,
  type LinkSample,
} from './sdwan';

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

/** The period the question asks about: 18:00, the evening rush. */
export const RUSH_PERIOD = 1;

const linkOf = (id: string) => UPLINKS.find((link) => link.id === id)!;

/** The policies whose chosen link misses their needs in `period`. */
export function missedPolicies(period: number, slaCheck: boolean): readonly AppPolicy[] {
  return POLICIES.filter(
    (policy) => !meets(linkOf(choose(policy, period, slaCheck)).samples[period]!, policy),
  );
}

/** The measurements that miss a policy's limits, in Japanese. */
function missesJa(sample: LinkSample, policy: AppPolicy): string[] {
  return [
    ...(sample.latencyMs > policy.sla.latencyMs
      ? [`遅延 ${sample.latencyMs} ms が上限 ${policy.sla.latencyMs} ms を超過`]
      : []),
    ...(sample.jitterMs > policy.sla.jitterMs
      ? [`揺らぎ ${sample.jitterMs} ms が上限 ${policy.sla.jitterMs} ms を超過`]
      : []),
    ...(sample.lossPct > policy.sla.lossPct
      ? [`損失 ${sample.lossPct} % が上限 ${policy.sla.lossPct} % を超過`]
      : []),
  ];
}

export function sdwanRuleBreak(): RuleBreakSpec {
  const p = RUSH_PERIOD;
  const offMissed = missedPolicies(p, false);
  const ids = offMissed.map((policy) => policy.id).join(',');
  const answer =
    ids === ''
      ? 'none'
      : offMissed.length === POLICIES.length
        ? 'all-three'
        : ids === 'voice,video'
          ? 'voice-video'
          : null;
  if (!answer) throw new Error(`no option for ${ids}`);
  const cheapest = linkOf(choose(POLICIES[0]!, p, false));
  const rush = cheapest.samples[p]!;
  const fineAllDay = Array.from({ length: PERIODS }, (_, i) => i).filter(
    (i) => missedPolicies(i, false).length === 0,
  ).length;
  const onList = (lang: 'en' | 'ja') =>
    POLICIES.map((policy) => `${policy.name[lang]} → ${linkOf(choose(policy, p)).name[lang]}`).join(
      lang === 'en' ? ', ' : '、',
    );
  const missList = offMissed
    .map((policy) => `${policy.name.en} (${misses(cheapest, policy, p).join(', ')})`)
    .join('; ');
  const missListJa = offMissed
    .map((policy) => `${policy.name.ja}（${missesJa(rush, policy).join('、')}）`)
    .join('、');
  const kept = POLICIES.filter((policy) => !offMissed.includes(policy));
  return {
    id: 'sdwan-sla-check',
    rule: {
      en: 'For each kind of traffic, SD-WAN compares every link’s measured latency, jitter and loss with that traffic’s limits and uses only a link that meets them (an application policy with a performance criterion, MEF 70.1; the timers and limits are vendor practice).',
      ja: 'SD-WAN は通信の種類ごとに、各回線で測った遅延・揺らぎ・損失をその通信の上限と比べ、上限を満たす回線だけを使います（MEF 70.1 のアプリケーションポリシーの性能条件。測る間隔や上限値は製品ごとの実装です）。',
    },
    question: {
      en: `At 18:00 the ${cheapest.name.en} measures ${rush.latencyMs} ms, ${rush.jitterMs} ms of jitter and ${rush.lossPct} % loss. Suppose SD-WAN skipped comparing the measurements and always used the cheapest link. Which kinds of traffic would then run on a link that misses their needs?`,
      ja: `18:00 の${cheapest.name.ja}は、遅延 ${rush.latencyMs} ms、揺らぎ ${rush.jitterMs} ms、損失 ${rush.lossPct} % です。もし SD-WAN が測定値を比べずに、いつもいちばん安い回線を使ったら、条件を満たさない回線を走ることになる通信はどれでしょう？`,
    },
    options: [
      {
        id: 'none',
        label: {
          en: 'None: the cheapest line is good enough for everything most of the day.',
          ja: 'どれもない。いちばん安い回線は、1 日のほとんどで何にでも十分だから。',
        },
      },
      {
        id: 'voice-video',
        label: {
          en: 'Voice calls and video meetings; the nightly backup still gets what it needs.',
          ja: '音声通話とビデオ会議。夜間バックアップは条件を満たしたまま。',
        },
      },
      {
        id: 'all-three',
        label: {
          en: 'All three: none of them can bear a line that busy.',
          ja: '3 つすべて。そこまで混んだ回線にはどれも耐えられない。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With the check, at 18:00: ${onList('en')}. Each runs on a link that meets its limits.`,
      ja: `比べると、18:00 は ${onList('ja')}。どれも上限を満たす回線を走ります。`,
    },
    withoutRule: {
      en: `Without it, all ${POLICIES.length} ride the ${cheapest.name.en}, and ${offMissed.length} of ${POLICIES.length} miss their needs: ${missList}. Only ${kept.map((policy) => policy.name.en).join(', ')} is still within its limits.`,
      ja: `比べないと、${POLICIES.length} つすべてが${cheapest.name.ja}を走り、${POLICIES.length} つのうち ${offMissed.length} つが条件を外れます。${missListJa}。上限内に収まるのは${kept.map((policy) => policy.name.ja).join('、')}だけです。`,
    },
    protects: {
      en: `In ${fineAllDay} of the ${PERIODS} moments of the day the cheapest line meets every policy, so the check costs nothing then; it is what moves voice and video off the line only during the rush, instead of leaving calls to break up for as long as the rush lasts.`,
      ja: `1 日の ${PERIODS} つの時点のうち ${fineAllDay} つでは、いちばん安い回線がすべての条件を満たすので、比べても費用は増えません。混雑のときだけ音声とビデオをその回線から移すのがこの比較で、比べなければ混雑の間ずっと通話が途切れます。`,
    },
  };
}
