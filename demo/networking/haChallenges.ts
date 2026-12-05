/** REQ-449/450 — the gateway-HA lesson's challenge, checked by its VRRP election (TC-3103, TC-3104). */
import { VrrpOrchestrator } from '../../src/layers/l3-network/VrrpOrchestrator';
import type { VrrpMember } from '../../src/types/vrrp';
import type { Challenge } from '../components/LessonChallenges';

export const VIRTUAL_IP = '10.10.0.1';
export const R1_PRIORITY = 150;
export const R2_DEFAULT_PRIORITY = 110;
/**
 * A backup's configurable priority (RFC 5798 §5.2.4): 255 is kept for the
 * router that owns the address and 0 means "stop being master".
 */
export const R2_PRIORITY_RANGE = { min: 1, max: 254 } as const;

/** The lesson's VRRP group 10: R1 and R2, R2 at `r2Priority`. */
export function haMembers(r2Priority: number = R2_DEFAULT_PRIORITY): readonly VrrpMember[] {
  return [
    {
      nodeId: 'r1',
      interfaceId: 'r1-lan',
      realIp: '10.10.0.2',
      config: { vrid: 10, virtualIp: VIRTUAL_IP, priority: R1_PRIORITY, advertIntervalMs: 1000 },
    },
    {
      nodeId: 'r2',
      interfaceId: 'r2-lan',
      realIp: '10.10.0.3',
      config: { vrid: 10, virtualIp: VIRTUAL_IP, priority: r2Priority, advertIntervalMs: 1000 },
    },
  ];
}

/** Which router answers for the virtual gateway (the orchestrator's election). */
export function haMaster(r2Priority: number, r1Down: boolean): VrrpMember | null {
  const orchestrator = new VrrpOrchestrator(haMembers(r2Priority));
  if (r1Down) orchestrator.markNodeDown('r1');
  return orchestrator.currentMaster(VIRTUAL_IP);
}

/** The lowest R2 priority that makes R2 master with R1 up (the election, searched). */
export function lowestTakeoverPriority(): number {
  for (let priority = R2_PRIORITY_RANGE.min; priority <= R2_PRIORITY_RANGE.max; priority++) {
    if (haMaster(priority, false)?.nodeId === 'r2') return priority;
  }
  return R2_PRIORITY_RANGE.max + 1;
}

export interface HaChallengeState {
  readonly r2Priority: number;
  readonly r1Down: boolean;
}

export function haChallenges(state: HaChallengeState): Challenge[] {
  const lowest = lowestTakeoverPriority();
  const [r1, r2] = haMembers(lowest);
  const below = haMaster(lowest - 1, false);
  const master = haMaster(state.r2Priority, state.r1Down);

  return [
    {
      id: 'r2-takes-over',
      goal: {
        en: `With R1 still up, make R2 the master — at the lowest R2 priority that does it.`,
        ja: `R1 が動いたまま、R2 をマスタにしてください。R2 の優先度は、そうなる最も低い値にします。`,
      },
      hint: {
        en: 'Two routers with the same priority: which one does VRRP pick, and by what?',
        ja: '優先度が同じ 2 台なら、VRRP はどちらを、何で選びますか？',
      },
      reached: !state.r1Down && master?.nodeId === 'r2' && state.r2Priority === lowest,
      // RFC 5798 §6.4.3: an advertisement of equal priority from a greater
      // primary address wins, so a tie goes to the higher address.
      why: {
        en: `At ${lowest}, R2 ties R1’s ${r1!.config.priority}, and VRRP breaks a tie by the higher primary address: R2’s ${r2!.realIp} beats R1’s ${r1!.realIp}, so R2 answers for ${VIRTUAL_IP}. At ${lowest - 1}, ${below?.nodeId.toUpperCase()} stays master. The hosts notice nothing: the gateway keeps the same IP and virtual MAC.`,
        ja: `${lowest} なら R2 は R1 の ${r1!.config.priority} と同じで、VRRP は同点を実アドレスの大きい方で決めます。R2 の ${r2!.realIp} が R1 の ${r1!.realIp} より大きいので、${VIRTUAL_IP} に応答するのは R2 です。${lowest - 1} なら ${below?.nodeId.toUpperCase()} がマスタのままです。ゲートウェイの IP も仮想 MAC も変わらないので、ホストは何も気づきません。`,
      },
      // A priority: anyone who knows the tie rule names it exactly, and the
      // naive "one more than R1" is one step off, so no slack.
      estimate: {
        unit: { en: 'priority', ja: '優先度' },
        value: lowest,
        tolerance: 0,
        question: {
          en: `First, estimate: R1 has priority ${R1_PRIORITY}. What is the lowest priority that makes R2 master? (${R2_PRIORITY_RANGE.min}–${R2_PRIORITY_RANGE.max})`,
          ja: `まず予想：R1 の優先度は ${R1_PRIORITY} です。R2 がマスタになる最も低い優先度は？（${R2_PRIORITY_RANGE.min}〜${R2_PRIORITY_RANGE.max}）`,
        },
        gapLow: {
          en: `Too low: below ${lowest}, R1’s ${R1_PRIORITY} is higher, and the higher priority is master.`,
          ja: `低すぎます。${lowest} より下では R1 の ${R1_PRIORITY} の方が高く、優先度の高い方がマスタです。`,
        },
        gap: {
          en: `A tie is enough: at ${lowest} both have ${R1_PRIORITY}, and VRRP picks the higher primary address, R2’s ${r2!.realIp} over R1’s ${r1!.realIp}. ${lowest + 1} also works, but is not the lowest.`,
          ja: `同点で足ります。${lowest} なら両方 ${R1_PRIORITY} で、VRRP は実アドレスの大きい方、R1 の ${r1!.realIp} より R2 の ${r2!.realIp} を選びます。${lowest + 1} でもなりますが、最も低い値ではありません。`,
        },
      },
    },
  ];
}
