/**
 * "What if a rule broke?" for the MAC learning lesson (REQ-451): a dynamic
 * filtering entry not refreshed for the ageing time is removed (IEEE
 * 802.1Q-2022 §8.8.3, recommended ageing time 300 s). With ageing off, a host
 * that moves to another port and stays silent is unreachable for as long as
 * it stays silent: the switch keeps forwarding its frames to the old port.
 */
import type { Bilingual } from '../components/LessonChallenges';
import {
  AGEING_TIME_S,
  A_LAST_SENT_S,
  HOSTS,
  HOST_IDS,
  SCENE_ONE,
  replay,
  type HostId,
  type Step,
} from './macLearning';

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

/** A moves from port 1 to port 3 at this time and never sends again. */
export const MOVE_AT_S = 5;
/** The new port. */
export const NEW_PORT = 3;
/** B sends to A at these times: soon after the move, once the ageing time has run out, an hour later. */
export const SEND_TIMES_S: readonly number[] = [10, A_LAST_SENT_S + AGEING_TIME_S, 3600];

export interface SilentMoveResult {
  /** For each of B's frames: whether it reached A on its new port. */
  readonly delivered: readonly boolean[];
  /** For each of B's frames: the ports it left by. */
  readonly egress: readonly (readonly number[])[];
}

/** Scene 1, then A moves silently and B sends to A at SEND_TIMES_S. */
export function silentMove(ageing: boolean): SilentMoveResult {
  const steps = replay(
    [
      ...SCENE_ONE,
      { kind: 'move', atS: MOVE_AT_S, host: 'A', port: NEW_PORT },
      ...SEND_TIMES_S.map((atS) => ({
        kind: 'frame' as const,
        atS,
        src: 'B' as const,
        dst: 'A' as const,
      })),
    ],
    // No ageing: no amount of silence is long enough to remove an entry.
    ageing ? AGEING_TIME_S : Number.POSITIVE_INFINITY,
  ).slice(SCENE_ONE.length);
  return {
    delivered: steps.map((step) => step.delivered === true),
    egress: steps.map((step) => step.egress),
  };
}

export interface MovedLab {
  /** B → A, `idleS` seconds after A last sent, with ageing off. */
  readonly step: Step;
  /** Where each host is: A on its new port. */
  readonly where: Readonly<Record<HostId, number>>;
  /** What the lab prints, from the step. */
  readonly text: Bilingual;
}

/**
 * The ageing lab while ageing is off (REQ-451): the same silent move as the
 * rule break's question, so the lab shows the frame the broken rule loses.
 */
export function movedLab(idleS: number): MovedLab {
  const steps = replay(
    [
      ...SCENE_ONE,
      { kind: 'move', atS: MOVE_AT_S, host: 'A', port: NEW_PORT },
      { kind: 'frame', atS: A_LAST_SENT_S + idleS, src: 'B', dst: 'A' },
    ],
    Number.POSITIVE_INFINITY,
  );
  const step = steps[steps.length - 1]!;
  const where = {
    ...(Object.fromEntries(HOST_IDS.map((id) => [id, HOSTS[id].port])) as Record<HostId, number>),
    A: NEW_PORT,
  };
  const out = step.egress.join(', ');
  return {
    step,
    where,
    text: step.delivered
      ? {
          en: `A is on port ${NEW_PORT} now. B → A leaves by ports ${out} and reaches A.`,
          ja: `A は今ポート ${NEW_PORT}。B → A はポート ${out} から出て、A に届きます。`,
        }
      : {
          en: `A is on port ${NEW_PORT} now. B → A leaves by port ${out} only and does not reach A.`,
          ja: `A は今ポート ${NEW_PORT}。B → A はポート ${out} からだけ出て、A には届きません。`,
        },
  };
}

const count = (result: SilentMoveResult) => result.delivered.filter(Boolean).length;
const firstDelivered = (result: SilentMoveResult) => {
  const index = result.delivered.indexOf(true);
  return index < 0 ? null : SEND_TIMES_S[index]!;
};

export function macLearningRuleBreak(): RuleBreakSpec {
  const on = silentMove(true);
  const off = silentMove(false);
  const total = SEND_TIMES_S.length;
  const [t1, t2, t3] = SEND_TIMES_S as [number, number, number];
  const answer =
    count(off) === total ? 'still-delivered' : count(off) === 0 ? 'never' : 'flooded-forever';
  const onFirst = firstDelivered(on);
  return {
    id: 'mac-learning-ageing',
    rule: {
      en: `An entry that is not refreshed by a frame from that address for the ageing time (${AGEING_TIME_S} s) is removed from the table (IEEE 802.1Q §8.8.3).`,
      ja: `その MAC アドレスからのフレームで ${AGEING_TIME_S} 秒（エージングタイム）更新されなかったエントリは、表から消されます（IEEE 802.1Q §8.8.3）。`,
    },
    question: {
      en: `After the “A host moves” scene, take the same move again: at ${MOVE_AT_S} s A moves, with port 1's link still up, silently to port ${NEW_PORT}, and then never sends a frame. B sends to A at ${t1} s, ${t2} s and ${t3} s. If the switch never removed old entries, which of B's frames would reach A?`,
      ja: `「ホストが移動する」の場面のあと、同じ移動をもう一度考えます。A は ${MOVE_AT_S} 秒に、ポート 1 のリンクは上がったまま、黙ってポート ${NEW_PORT} へ移り、それから一度もフレームを送りません。B は ${t1} 秒、${t2} 秒、${t3} 秒に A 宛てに送ります。スイッチが古いエントリを一切消さなかったら、B のフレームのうち A に届くのはどれでしょう？`,
    },
    options: [
      {
        id: 'still-delivered',
        label: {
          en: 'All of them: a full table only makes forwarding faster.',
          ja: 'すべて届く。表が埋まっていれば転送が速くなるだけ。',
        },
      },
      {
        id: 'never',
        label: {
          en: 'None of them, for as long as A stays silent.',
          ja: 'A が黙っている限り、1 つも届かない。',
        },
      },
      {
        id: 'flooded-forever',
        label: {
          en: 'Only the later ones: the switch notices the move and floods them.',
          ja: '後のほうだけ届く。スイッチが移動に気づいてフラッディングするから。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With ageing, ${count(on)} of ${total} frames reach A. The one at ${t1} s still goes out of port 1 and is lost, but A's entry ages out ${AGEING_TIME_S} s after A last spoke, so from ${onFirst} s on the switch floods B's frames and A gets them on port ${NEW_PORT}.`,
      ja: `エージングがあると、${total} 個のうち ${count(on)} 個が A に届きます。${t1} 秒のフレームはまだポート 1 から出て失われますが、A のエントリは A が最後に送ってから ${AGEING_TIME_S} 秒で消えるので、${onFirst} 秒からは B のフレームがフラッディングされ、A はポート ${NEW_PORT} で受け取れます。`,
    },
    withoutRule: {
      en: `Without ageing, ${count(off)} of ${total} frames reach A. The table says port 1 forever, so every frame, even the one at ${t3} s, leaves by port 1 only, where nobody is. A becomes reachable again only when it sends a frame itself.`,
      ja: `エージングがないと、${total} 個のうち届くのは ${count(off)} 個です。表がずっとポート 1 を示すので、${t3} 秒のフレームまでどれもポート 1 からだけ出ていき、そこには誰もいません。A に再び届くのは、A 自身がフレームを送ったときだけです。`,
    },
    protects: {
      en: `Ageing puts a limit on how long a wrong entry can last: a host that moved without speaking (a printer, a server that only answers, a VM moved to another host) is unreachable for at most ${AGEING_TIME_S} s after it last spoke instead of until it speaks again. It also lets the table forget hosts that left, so it does not fill up.`,
      ja: `エージングは、誤ったエントリが残る時間に上限を設けます。黙ったまま移動したホスト（プリンタ、応答するだけのサーバ、別ホストへ移した VM など）に届かないのは、再び話すまでではなく、最後に話してから最大 ${AGEING_TIME_S} 秒です。いなくなったホストを忘れられるので、表があふれることもありません。`,
    },
  };
}
