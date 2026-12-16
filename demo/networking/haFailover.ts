/**
 * What the HA lesson's VRRP group does over time when R1 fails and when it
 * returns (REQ-643). A backup takes the gateway when its Master Down timer
 * ends: 3 × the advertisement interval plus a skew that is shorter the higher
 * its priority (RFC 9568 §6.1, as in RFC 5798).
 */
import { masterDownIntervalMs } from '../../src/layers/l3-network/VrrpStateMachine';
import type { Bilingual } from '../components/LessonChallenges';
import type { PredictQuestion } from './PredictAndSend';
import { R1_PRIORITY, VIRTUAL_IP, haMaster, haMembers } from './haChallenges';

export interface HaChange {
  readonly kind: 'fail' | 'restore';
  /** How long the new master's timer runs; 0 when the master does not change. */
  readonly ms: number;
  readonly r2Priority: number;
}

export function haChange(kind: HaChange['kind'], r2Priority: number): HaChange {
  const [r1, r2] = haMembers(r2Priority);
  const changes = haMaster(r2Priority, false)?.nodeId === 'r1';
  const waiting = kind === 'fail' ? r2! : r1!;
  return { kind, r2Priority, ms: changes ? masterDownIntervalMs(waiting.config) : 0 };
}

/** Who answers for the virtual gateway this long after the change; null: nobody. */
export function haMasterAfter(change: HaChange, elapsedMs: number): 'r1' | 'r2' | null {
  if (change.ms === 0 || (change.kind === 'fail' && elapsedMs >= change.ms)) return 'r2';
  if (change.kind === 'fail') return null;
  return elapsedMs >= change.ms ? 'r1' : 'r2';
}

/** 3570 → "3.57". */
export const seconds = (ms: number): string => (ms / 1000).toFixed(2);

export function haQuestion(r2Priority: number, answered: HaChange | null): PredictQuestion {
  return {
    id: 'gap',
    question: {
      en: `The master sends an advertisement every second. R1 fails just after one. How long until a router answers for ${VIRTUAL_IP} again?`,
      ja: `マスタは 1 秒ごとに広告を送ります。R1 が広告を送った直後に落ちました。${VIRTUAL_IP} に応答するルータが戻るまで、どれくらいかかる？`,
    },
    options: [
      { id: 'none', label: { en: 'No time: there is no gap', ja: 'かからない。途切れない' } },
      {
        id: 'one',
        label: {
          en: 'A little over 1 s: one advertisement is missed',
          ja: '1 秒と少し。広告が 1 回来ないとき',
        },
      },
      {
        id: 'three',
        label: {
          en: 'Between 3 and 4 s: three are missed, and a little more',
          ja: '3 秒から 4 秒の間。3 回来なくて、さらに少し',
        },
      },
      { id: 'never', label: { en: 'Until R1 is repaired', ja: 'R1 を直すまで' } },
    ],
    answer: answered ? (haChange('fail', r2Priority).ms === 0 ? 'none' : 'three') : undefined,
  };
}

export function haWhy(change: HaChange): Bilingual {
  const { ms, r2Priority } = change;
  if (ms === 0) {
    return {
      en: `R2’s priority, ${r2Priority}, already wins over R1’s ${R1_PRIORITY}, so R2 was answering for ${VIRTUAL_IP} and went on answering. R1 was only the backup.`,
      ja: `R2 の優先度 ${r2Priority} はもともと R1 の ${R1_PRIORITY} に勝っているので、${VIRTUAL_IP} に応答していたのは R2 で、そのまま続きます。R1 はバックアップでした。`,
    };
  }
  const priority = change.kind === 'fail' ? r2Priority : R1_PRIORITY;
  const skew = seconds(ms - 3000);
  if (change.kind === 'fail') {
    return {
      en: `${seconds(ms)} s. R2 is not told that R1 failed: it only stops hearing it. It waits 3 × 1 s, then a skew of (256 − ${priority}) / 256 = ${skew} s, and becomes master. Until then packets to the gateway are lost. The higher a backup’s priority, the shorter its skew, so the best backup acts first. R2 takes over the same IP and the same virtual MAC, so the hosts’ ARP tables stay right and nothing changes on them.`,
      ja: `${seconds(ms)} 秒です。R2 は R1 が落ちたと知らされるのではなく、広告が聞こえなくなるだけです。3 × 1 秒待ち、さらにスキュー (256 − ${priority}) / 256 = ${skew} 秒だけ待ってからマスタになります。それまでゲートウェイあてのパケットは失われます。優先度が高いバックアップほどスキューが短いので、いちばん良いバックアップが先に動きます。R2 は同じ IP と同じ仮想 MAC を引き継ぐため、ホストの ARP 表は正しいままで、ホスト側は何も変えずに済みます。`,
    };
  }
  return {
    en: `R1 came back as a backup. It hears R2, but R2’s priority ${r2Priority} is lower than its own ${R1_PRIORITY}, so it ignores those advertisements and lets its own timer run out: 3 s + (256 − ${priority}) / 256 = ${seconds(ms)} s. Then it is master again (preemption). R2 answered the whole time, so nothing was lost.`,
    ja: `R1 はバックアップとして戻りました。R2 の広告は聞こえますが、R2 の優先度 ${r2Priority} は自分の ${R1_PRIORITY} より低いので無視し、自分のタイマーが切れるのを待ちます。3 秒 + (256 − ${priority}) / 256 = ${seconds(ms)} 秒です。そこで再びマスタになります（プリエンプション）。その間も R2 が応答していたので、失われたパケットはありません。`,
  };
}
