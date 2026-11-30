/**
 * The QoS queuing lesson's "what if a rule broke?" (REQ-451): low-latency
 * queuing polices its strict-priority class. RFC 2598 §2 (carried into the EF
 * PHB of RFC 3246 §2.10): an EF implementation that lets EF pre-empt other traffic
 * without limit, such as a priority queue, MUST include some means to limit the
 * damage EF can do to other traffic, for example a token-bucket rate limiter.
 * The scene is the lesson's congested link under LLQ with the backup wrongly
 * marked EF; every number comes from `runLink` in qosQueuing.ts, with the
 * priority class policed ('llq') and not ('priority-unpoliced').
 */
import type { Bilingual } from '../components/LessonChallenges';
import { LINK_BPS, PRIORITY_BPS, ROGUE_MBPS, runLink } from './qosQueuing';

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

const mbps = (value: number) => `${value.toFixed(2)} Mbit/s`;
const ms = (us: number) => `${Math.round(us / 1000)} ms`;

export function qosQueuingRuleBreak(): RuleBreakSpec {
  const kept = runLink({ scheduler: 'llq', rogueEf: true });
  const broken = runLink({ scheduler: 'priority-unpoliced', rogueEf: true });

  // What the model says happens with the policer off, against each prediction.
  const holds = {
    same:
      broken.voice.lossPct === kept.voice.lossPct &&
      Math.abs(broken.bulk.mbpsDuringTransfer - kept.bulk.mbpsDuringTransfer) < 0.1,
    'calls-worse': broken.voice.lossPct > kept.voice.lossPct,
    'bulk-starved':
      broken.voice.lossPct < kept.voice.lossPct &&
      broken.bulk.mbpsDuringTransfer < kept.bulk.mbpsDuringTransfer / 2,
    fair: Math.abs(broken.bulk.mbpsDuringTransfer - LINK_BPS / 2e6) < 1,
  } as const;
  const options = [
    {
      id: 'same',
      label: {
        en: 'Nothing changes: the scheduler still leaves bulk its share of the link',
        ja: '何も変わらない（スケジューラが今までどおりバルクの取り分を残す）',
      },
    },
    {
      id: 'calls-worse',
      label: {
        en: 'Calls lose more packets: the backup now crowds them out of the priority queue',
        ja: '通話の損失が増える（バックアップが優先キューから通話を押し出す）',
      },
    },
    {
      id: 'bulk-starved',
      label: {
        en: 'Calls stop losing packets, but bulk is left a sliver of the link',
        ja: '通話の損失はなくなるが、バルクにはリンクのごく一部しか残らない',
      },
    },
    {
      id: 'fair',
      label: {
        en: 'EF and bulk end up sharing the link about half and half',
        ja: 'EF とバルクでリンクをほぼ半分ずつ分け合う',
      },
    },
  ] as const;
  const answer = options.find((option) => holds[option.id])!.id;

  return {
    id: 'qos-queuing',
    rule: {
      en: `Under low-latency queuing the priority class (EF) is policed to ${PRIORITY_BPS / 1e6} Mbit/s: EF beyond that is dropped, however urgent it is marked.`,
      ja: `低遅延キューイング（LLQ）では優先クラス（EF）を ${PRIORITY_BPS / 1e6} Mbit/s にポリシングします。それを超えた EF は、どれほど急ぎの印が付いていても捨てられます。`,
    },
    question: {
      en: `The ${LINK_BPS / 1e6} Mbit/s link runs LLQ, and the backup job is wrongly marked EF too (+${ROGUE_MBPS} Mbit/s). Take the policer off the priority class and keep everything else. While the bulk transfer runs, what happens?`,
      ja: `${LINK_BPS / 1e6} Mbit/s のリンクは LLQ で動いていて、バックアップ処理まで誤って EF になっています（+${ROGUE_MBPS} Mbit/s）。優先クラスからポリサーだけを外し、ほかはそのままにします。バルク転送の間、どうなるでしょう？`,
    },
    options,
    answer,
    withRule: {
      en: `Policed: EF is held to ${PRIORITY_BPS / 1e6} Mbit/s, so the backup gets ${mbps(kept.rogue.mbpsDuringTransfer)} and bulk keeps ${mbps(kept.bulk.mbpsDuringTransfer)} (worst wait ${ms(kept.bulk.maxDelayUs)}). The policer cannot tell calls from the backup, so calls lose ${kept.voice.lossPct} % of their packets.`,
      ja: `ポリシングあり：EF は ${PRIORITY_BPS / 1e6} Mbit/s に抑えられ、バックアップは ${mbps(kept.rogue.mbpsDuringTransfer)}、バルクは ${mbps(kept.bulk.mbpsDuringTransfer)} を保ちます（最大の待ち ${ms(kept.bulk.maxDelayUs)}）。ポリサーは通話とバックアップを区別できないので、通話も ${kept.voice.lossPct} % のパケットを失います。`,
    },
    withoutRule: {
      en: `Not policed: calls lose ${broken.voice.lossPct} %, but the backup takes ${mbps(broken.rogue.mbpsDuringTransfer)} first and bulk is left ${mbps(broken.bulk.mbpsDuringTransfer)}: it loses ${broken.bulk.lossPct} % of its packets and the rest wait up to ${ms(broken.bulk.maxDelayUs)}.`,
      ja: `ポリシングなし：通話の損失は ${broken.voice.lossPct} % になりますが、バックアップが先に ${mbps(broken.rogue.mbpsDuringTransfer)} を使い、バルクには ${mbps(broken.bulk.mbpsDuringTransfer)} しか残りません。バルクは ${broken.bulk.lossPct} % のパケットを失い、残りも最大 ${ms(broken.bulk.maxDelayUs)} 待たされます。`,
    },
    protects: {
      en: `A strict-priority queue is always served first, so whatever is marked EF can take the whole link. The policer caps that damage: anything mis-marked EF costs the other classes at most ${PRIORITY_BPS / 1e6} Mbit/s, so bulk keeps ${mbps(kept.bulk.mbpsDuringTransfer)} instead of ${mbps(broken.bulk.mbpsDuringTransfer)}. The calls’ ${kept.voice.lossPct} % loss is the marking’s fault, and fixing the marking, not removing the policer, cures it.`,
      ja: `完全優先キューは常に先に送られるので、EF の印が付いたものはリンク全体を使えてしまいます。ポリサーはその被害に上限を設けます。誤って EF になったものがあっても、ほかのクラスが失うのは最大 ${PRIORITY_BPS / 1e6} Mbit/s で、バルクには ${mbps(broken.bulk.mbpsDuringTransfer)} ではなく ${mbps(kept.bulk.mbpsDuringTransfer)} が残ります。通話の ${kept.voice.lossPct} % の損失はマーキングの誤りのせいで、直すべきはポリサーではなくマーキングです。`,
    },
  };
}
