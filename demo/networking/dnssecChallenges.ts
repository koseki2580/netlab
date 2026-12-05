/**
 * The DNSSEC lesson's challenges (REQ-449, REQ-450): goals reached with the
 * lesson's own controls — the scenario tabs (each revealed after a
 * prediction) and the validator's clock on the "old signature" scenario.
 * Every `reached` and every number in `why` comes from `validate` in
 * dnssec.ts.
 *
 * RFC 4035 §5.3.1: an RRSIG is usable only while the validator's time is
 * within [inception, expiration], both inclusive. RFC 4035 §5.2 / RFC 4033
 * §5: a delegation proven to have no DS ends the chain as Insecure, not
 * Bogus.
 */
import type { Challenge } from '../components/LessonChallenges';
import { MAX_DAY, received, validate, type ScenarioId } from './dnssec';

export interface DnssecExplore {
  readonly scenario: ScenarioId;
  /** Which scenarios the learner has revealed (predicted, then validated). */
  readonly revealed: Readonly<Record<ScenarioId, boolean>>;
  /** The validator's clock, in days (the slider on the "old signature" card). */
  readonly nowDay: number;
}

const secureOn = (day: number) => validate('expired', day).verdict === 'secure';

/** The last day on which the old signature still validates (REQ-450): 30, its inclusive expiration. */
export const LAST_SECURE_DAY = (() => {
  for (let day = MAX_DAY; day >= 0; day -= 1) if (secureOn(day)) return day;
  return 0;
})();

export function dnssecChallenges(state: DnssecExplore): Challenge[] {
  const onClock = state.scenario === 'expired' && state.revealed.expired;
  const clock = validate('expired', state.nowDay);
  const answerWindow = received('expired').answer.rrsig;
  const stopped = clock.stoppedAt === null ? null : clock.steps[clock.stoppedAt - 1]!;

  const lastSecure =
    onClock && secureOn(state.nowDay) && (state.nowDay >= MAX_DAY || !secureOn(state.nowDay + 1));
  const earlyFail =
    onClock && stopped !== null && stopped.failure === 'not-yet-valid' && stopped.id < 6;
  const current = validate(state.scenario);
  const unverified = state.revealed[state.scenario] && current.verdict === 'insecure';
  const noDsStep = current.steps.find((step) => step.result === 'no-ds');

  return [
    {
      id: 'last-secure-day',
      goal: {
        en: 'On “Old signature”, move only the validator’s clock: find the last day on which the answer is still Secure.',
        ja: '「古い署名」で、検証する側の時計だけを動かして、答えがまだ Secure になる最後の日を見つけてください。',
      },
      hint: {
        en: 'Each RRSIG carries its own validity window. Which window ends first along the chain, and does its last day still count?',
        ja: 'RRSIG はそれぞれ有効期間を持っています。連鎖の中で最初に終わるのはどの期間で、その最後の日はまだ有効でしょうか？',
      },
      reached: lastSecure,
      why: {
        en: `On day ${state.nowDay} all ${clock.steps.length} checks pass. The A record’s RRSIG was made for days ${answerWindow.inception}–${answerWindow.expiration}, and the expiration day itself still counts (RFC 4035 §5.3.1). On day ${state.nowDay + 1} that signature is past its expiration, step 6 fails on time, and the answer becomes Bogus — the zone has to re-sign before then.`,
        ja: `${state.nowDay} 日目には ${clock.steps.length} つの確認がすべて合格します。A レコードの RRSIG の有効期間は ${answerWindow.inception}〜${answerWindow.expiration} 日目で、期限の日そのものはまだ有効です（RFC 4035 §5.3.1）。${state.nowDay + 1} 日目にはこの署名が期限を過ぎ、手順 6 が時刻で不合格になって答えは Bogus になります。ゾーンはそれまでに署名し直す必要があります。`,
      },
      // Tolerance 0: the slider moves by whole days, and whether the expiration
      // day itself counts is exactly what the estimate tests.
      estimate: {
        unit: { en: 'day', ja: '日目' },
        value: LAST_SECURE_DAY,
        tolerance: 0,
        question: {
          en: `First, estimate: on which day is the old signature Secure for the last time? (The clock runs from day 0 to day ${MAX_DAY}.)`,
          ja: `まず予想：古い署名で答えが最後に Secure になるのは何日目？（時計は 0〜${MAX_DAY} 日目）`,
        },
        gap: {
          en: `The A record’s RRSIG runs from day ${answerWindow.inception} to day ${answerWindow.expiration}, both inclusive, so day ${LAST_SECURE_DAY} is still Secure and day ${LAST_SECURE_DAY + 1} is the first Bogus day. The other signatures run to day 90, so they never end first.`,
          ja: `A レコードの RRSIG の有効期間は ${answerWindow.inception}〜${answerWindow.expiration} 日目で、両端を含みます。だから ${LAST_SECURE_DAY} 日目はまだ Secure で、${LAST_SECURE_DAY + 1} 日目が最初の Bogus です。ほかの署名は 90 日目まで有効なので、先に切れることはありません。`,
        },
        gapLow: {
          en: `Too early: the expiration day itself still counts (RFC 4035 §5.3.1). The A record’s RRSIG runs to day ${answerWindow.expiration} inclusive, so day ${LAST_SECURE_DAY} is still Secure.`,
          ja: `早すぎます。期限の日そのものはまだ有効です（RFC 4035 §5.3.1）。A レコードの RRSIG は ${answerWindow.expiration} 日目まで有効なので、${LAST_SECURE_DAY} 日目はまだ Secure です。`,
        },
        gapHigh: {
          en: `Too late: the chain is only as good as its first signature to expire. The DS signatures run to day 90, but the A record’s RRSIG ends on day ${answerWindow.expiration}, so from day ${LAST_SECURE_DAY + 1} step 6 fails.`,
          ja: `遅すぎます。連鎖は、いちばん早く切れる署名までしか持ちません。DS の署名は 90 日目まで有効ですが、A レコードの RRSIG は ${answerWindow.expiration} 日目で切れるので、${LAST_SECURE_DAY + 1} 日目からは手順 6 が不合格になります。`,
        },
      },
    },
    {
      id: 'stops-early',
      goal: {
        en: 'On “Old signature”, move only the clock so that validation stops before it ever reaches the A record’s signature, failing on time.',
        ja: '「古い署名」で時計だけを動かし、A レコードの署名にたどり着く前に、時刻のせいで検証が止まるようにしてください。',
      },
      hint: {
        en: 'The resolver checks from the root down and stops at the first failure. Which signature does it check first, and when does that signature start to be valid?',
        ja: 'リゾルバはルートから順に確かめ、最初の不合格で止まります。最初に確かめる署名はどれで、その署名はいつから有効でしょうか？',
      },
      reached: earlyFail,
      why: {
        en: `On day ${state.nowDay} step ${stopped?.id ?? ''} fails: its signature (${stopped?.subject ?? ''}) is valid only from day ${stopped?.window?.inception ?? ''}, so it is not yet valid. The resolver walks the chain from the trust anchor down and stops at the first failure, so steps ${(stopped?.id ?? 0) + 1}–6 are never checked; the client gets SERVFAIL. A validator whose clock is behind rejects good answers just as one whose clock is ahead does.`,
        ja: `${state.nowDay} 日目には手順 ${stopped?.id ?? ''} が不合格です。その署名（${stopped?.subject ?? ''}）は ${stopped?.window?.inception ?? ''} 日目から有効なので、まだ有効ではありません。リゾルバはトラストアンカーから順に確かめ、最初の不合格で止まるので、手順 ${(stopped?.id ?? 0) + 1}〜6 は確かめられず、クライアントには SERVFAIL が返ります。時計が遅れている検証者も、進んでいる検証者と同じく正しい答えを拒否します。`,
      },
    },
    {
      id: 'unverified-answer',
      goal: {
        en: `Find the scenario in which the client gets an address, but without the AD flag, and validate it.`,
        ja: 'クライアントにアドレスは返るのに AD フラグが付かないシナリオを見つけて、検証してください。',
      },
      hint: {
        en: 'A Bogus answer gives no address at all. What has to be missing from the chain for the resolver to answer without vouching for it?',
        ja: 'Bogus ならアドレスはまったく返りません。リゾルバが保証せずに答えるには、連鎖から何が欠けている必要があるでしょうか？',
      },
      reached: unverified,
      why: {
        en: `The chain stops at step ${noDsStep?.id ?? ''}: the parent proves with a signed NSEC record that it has no DS for shop.example., so there is nothing to check shop.example.’s key against. Nothing failed, so this is Insecure, not Bogus: the client gets ${current.address ?? ''} with rcode ${current.rcode}, AD flag ${current.ad ? 'set' : 'not set'}.`,
        ja: `連鎖は手順 ${noDsStep?.id ?? ''} で止まります。親は shop.example. の DS がないことを署名付きの NSEC レコードで証明しているので、shop.example. の鍵を照らし合わせる相手がありません。不合格になった確認はないので Bogus ではなく Insecure です。クライアントには ${current.address ?? ''} が ${current.rcode} で返り、AD フラグは${current.ad ? '付きます' : '付きません'}。`,
      },
    },
  ];
}
