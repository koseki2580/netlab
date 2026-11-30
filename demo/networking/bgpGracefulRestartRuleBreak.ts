/**
 * "What if a rule broke?" for the BGP graceful restart lesson (REQ-451): a
 * helper deletes the stale routes when the session is not back within the
 * Restart Time (RFC 4724 §4.2). With that rule off, a neighbour that died
 * for good leaves stale routes that are never removed, and the backup path
 * is never used.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { LESSON_DEFAULTS, scenario, simulate, type Outcome } from './bgpGracefulRestart';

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

/** The lesson's second scenario: R1 dies, GR helper, BFD with C bit 0, backup via R3. */
export function deadRouter(
  ignoreRestartTime: boolean,
  restartTimeMs: number = LESSON_DEFAULTS.restartTimeMs,
): Outcome {
  return simulate(
    scenario({
      gr: true,
      failure: 'whole-router',
      detection: 'bfd-c0',
      backup: true,
      restartTimeMs,
      ignoreRestartTime,
    }),
  );
}

/** The spec at the learner's Restart Time (the power-loss slider). */
export function bgpGracefulRestartRuleBreak(
  restartTimeMs: number = LESSON_DEFAULTS.restartTimeMs,
): RuleBreakSpec {
  const on = deadRouter(false, restartTimeMs);
  const off = deadRouter(true, restartTimeMs);
  const d = LESSON_DEFAULTS;
  const s = (ms: number) => Number((ms / 1000).toFixed(1));
  // Each option's claimed loss; the answer is the one the model computes.
  const claims: Record<string, number> = {
    same: on.lossMs,
    shorter: d.bfdDetectMs,
    longer: d.holdTimeMs,
    forever: Infinity,
  };
  const answer = Object.keys(claims).find((id) => claims[id] === off.lossMs) ?? 'none';
  return {
    id: 'bgpgr-restart-time',
    rule: {
      en: 'A helper deletes the stale routes if the session is not back within the Restart Time (RFC 4724 §4.2).',
      ja: 'セッションが Restart Time 以内に戻らなければ、ヘルパーは stale の経路を消します（RFC 4724 §4.2）。',
    },
    question: {
      en: `The same dead R1 as above: GR with a Restart Time of ${s(restartTimeMs)} s, BFD with the C bit at 0, a backup path through R3. If R2 ignored the Restart Time and had no other limit on how long it keeps stale routes, how long would traffic be lost?`,
      ja: `上と同じく R1 が止まったままです。GR は Restart Time ${s(restartTimeMs)} 秒、BFD は C ビット 0、R3 経由のバックアップ経路があります。R2 が Restart Time を無視し、stale の経路を残す期間にほかの上限もなかったら、通信はどれくらい失われるでしょう？`,
    },
    options: [
      {
        id: 'same',
        label: {
          en: `The same ${s(on.lossMs)} s: BFD already told R2 that R1 is gone.`,
          ja: `同じ ${s(on.lossMs)} 秒。R1 がいなくなったことは BFD がもう R2 に伝えている。`,
        },
      },
      {
        id: 'shorter',
        label: {
          en: `Only ${s(d.bfdDetectMs)} s: R2 moves to the backup as soon as BFD goes down.`,
          ja: `${s(d.bfdDetectMs)} 秒だけ。BFD が落ちたらすぐ R2 はバックアップへ移る。`,
        },
      },
      {
        id: 'longer',
        label: {
          en: `About ${s(d.holdTimeMs)} s: R2 waits for the hold timer instead.`,
          ja: `${s(d.holdTimeMs)} 秒ほど。代わりにホールドタイマーを待つ。`,
        },
      },
      {
        id: 'forever',
        label: {
          en: 'It never comes back: R2 keeps forwarding to the dead R1.',
          ja: '回復しない。R2 は止まった R1 へ転送し続ける。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With the rule, R2 keeps the stale routes from ${s(on.noticedMs)} s until the Restart Time runs out at ${s(on.deletedMs ?? 0)} s, then deletes them and uses the backup through R3: ${s(on.lossMs)} s of lost traffic.`,
      ja: `規則があると、R2 は ${s(on.noticedMs)} 秒から Restart Time が切れる ${s(on.deletedMs ?? 0)} 秒まで stale の経路を残し、そこで消して R3 経由のバックアップを使います。通信の断は ${s(on.lossMs)} 秒です。`,
    },
    withoutRule: {
      en: `Without it, the stale routes via R1 are never deleted (still there at the end of the ${s(off.endMs)} s shown). R2 always has a route via R1, so it never uses the backup, and every packet goes to a router that is powered off: the traffic never comes back.`,
      ja: `規則がないと、R1 経由の stale の経路はいつまでも消えません（表示した ${s(off.endMs)} 秒の最後でも残っています）。R2 には R1 経由の経路がずっとあるのでバックアップを使わず、すべてのパケットが電源の落ちたルータへ送られます。通信は回復しません。`,
    },
    protects: {
      en: `The Restart Time is R1’s promise of when it will be back. Holding R1 to it limits what a neighbour that never returns can cost: at most ${s(on.lossMs)} s here, instead of a black hole that lasts until someone clears the session by hand.`,
      ja: `Restart Time は「いつまでに戻る」という R1 の約束です。その約束を守らせることで、止まったネイバーの損失に上限が付きます。ここでは最大 ${s(on.lossMs)} 秒で、だれかが手でセッションをクリアするまで続くブラックホールにはなりません。`,
    },
  };
}
