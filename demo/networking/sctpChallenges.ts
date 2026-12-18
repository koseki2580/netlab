/**
 * The SCTP lesson's challenges (REQ-449): failover goals reached with the
 * lesson's own Path.Max.Retrans and RTO.Min sliders. Every `reached` and every
 * number in `why` comes from the failover model in sctp.ts.
 */
import type { Challenge } from '../components/LessonChallenges';
import {
  RECOVERY_MS,
  RFC_DEFAULTS,
  defaultFailoverParams,
  delayed,
  deliver,
  failover,
  type MessageId,
} from './sctp';

export interface SctpTuning {
  readonly pathMaxRetrans: number;
  readonly rtoMinMs: number;
}

/** The failover time limits the challenges ask for, ms. */
const FAST_MS = 10_000;
const SUB_SECOND_MS = 1000;
/** The fewest consecutive timeouts the sub-second challenge must still survive. */
const MIN_RETRANS = 2;

const secs = (ms: number) => Number((ms / 1000).toFixed(1));
const tuned = (tuning: SctpTuning) => failover({ ...defaultFailoverParams(), ...tuning });

/** The Path.Max.Retrans slider's range. */
export const PMR_MIN = 1;
export const PMR_MAX = 10;
/** The largest Path.Max.Retrans on the slider with which the model fails over within FAST_MS at the default RTO.Min. */
const MOST_PATIENT = Array.from({ length: PMR_MAX - PMR_MIN + 1 }, (_, i) => PMR_MIN + i)
  .filter(
    (pathMaxRetrans) =>
      tuned({ pathMaxRetrans, rtoMinMs: RFC_DEFAULTS.rtoMinMs }).failoverMs <= FAST_MS,
  )
  .reduce((a, b) => Math.max(a, b), 0);

export function sctpChallenges(tuning: SctpTuning): Challenge[] {
  const mine = tuned(tuning);
  const sum = mine.timeouts.map((x) => secs(x.rtoMs)).join(' + ');
  const more = tuned({ ...tuning, pathMaxRetrans: tuning.pathMaxRetrans + 1 });
  const lowerRto = tuned({ ...tuning, rtoMinMs: tuning.rtoMinMs + 100 });

  // 1. Keep Path.Max.Retrans at the default; fail over within 10 s with RTO.Min alone.
  const rtoOnly =
    tuning.pathMaxRetrans === RFC_DEFAULTS.pathMaxRetrans && mine.failoverMs <= FAST_MS;

  // 2. Keep RTO.Min at 1 s; the largest Path.Max.Retrans that still fails over within 10 s.
  const mostPatient =
    tuning.rtoMinMs === RFC_DEFAULTS.rtoMinMs &&
    mine.failoverMs <= FAST_MS &&
    more.failoverMs > FAST_MS;

  // 3. Under 1 s while still tolerating two consecutive timeouts.
  const subSecond = tuning.pathMaxRetrans >= MIN_RETRANS && mine.failoverMs < SUB_SECOND_MS;

  // The most patient setting's arithmetic, for the estimate.
  const patient = tuned({ pathMaxRetrans: MOST_PATIENT, rtoMinMs: RFC_DEFAULTS.rtoMinMs });
  const tooPatient = tuned({ pathMaxRetrans: MOST_PATIENT + 1, rtoMinMs: RFC_DEFAULTS.rtoMinMs });
  const patientSum = patient.timeouts.map((x) => secs(x.rtoMs)).join(' + ');
  const fewer = tuned({ pathMaxRetrans: MOST_PATIENT - 1, rtoMinMs: RFC_DEFAULTS.rtoMinMs });
  // Counting every timeout as RTO.Min (no doubling): the errors that fit before the limit.
  const flatCount = Math.floor(FAST_MS / RFC_DEFAULTS.rtoMinMs) - 1;

  return [
    {
      id: 'rto-min-only',
      goal: {
        en: `Make A move to the secondary within ${secs(FAST_MS)} s by changing only RTO.Min (keep Path.Max.Retrans at ${RFC_DEFAULTS.pathMaxRetrans}).`,
        ja: `RTO.Min だけを変えて（Path.Max.Retrans は ${RFC_DEFAULTS.pathMaxRetrans} のまま）、A が ${secs(FAST_MS)} 秒以内にセカンダリへ移るようにしてください。`,
      },
      hint: {
        en: 'The number of timeouts stays the same, and each one doubles the last. What sets the length of the first?',
        ja: 'タイムアウトの回数は変わらず、1 回ごとに前の 2 倍になります。最初の 1 回の長さを決めているのは何でしょう。',
      },
      reached: rtoOnly,
      why: {
        en: `With RTO.Min at ${tuning.rtoMinMs} ms the first RTO is ${mine.startRtoMs} ms, and the ${mine.timeouts.length} doubling timeouts add up to ${sum} = ${secs(mine.failoverMs)} s. Every timeout scales with the first, so RTO.Min ${tuning.rtoMinMs + 100} ms would take ${secs(lowerRto.failoverMs)} s.`,
        ja: `RTO.Min が ${tuning.rtoMinMs} ms なら最初の RTO は ${mine.startRtoMs} ms で、2 倍ずつ伸びる ${mine.timeouts.length} 回のタイムアウトの合計は ${sum} = ${secs(mine.failoverMs)} 秒です。どのタイムアウトも最初の 1 回に比例するので、RTO.Min を ${tuning.rtoMinMs + 100} ms にすると ${secs(lowerRto.failoverMs)} 秒かかります。`,
      },
    },
    {
      id: 'most-patient',
      goal: {
        en: `Keep RTO.Min at ${secs(RFC_DEFAULTS.rtoMinMs)} s. Before moving Path.Max.Retrans, add up the doubling timeouts (${secs(RFC_DEFAULTS.rtoMinMs)} s, then twice the last, …) to predict the largest value with which A still moves to the secondary within ${secs(FAST_MS)} s, then set it and check your sum against the table.`,
        ja: `RTO.Min は ${secs(RFC_DEFAULTS.rtoMinMs)} 秒のままにします。Path.Max.Retrans を動かす前に、2 倍ずつ伸びるタイムアウト（${secs(RFC_DEFAULTS.rtoMinMs)} 秒、その次は前の 2 倍、…）を足し合わせて、A が ${secs(FAST_MS)} 秒以内にセカンダリへ移れる最大の値を予想してください。そのあとその値にして、表で自分の合計を確かめてください。`,
      },
      hint: {
        en: 'Path.Max.Retrans = n means n + 1 timeouts. How does the total grow when each timeout is twice the last?',
        ja: 'Path.Max.Retrans = n ならタイムアウトは n + 1 回です。1 回ごとに 2 倍になるとき、合計はどう増えるでしょう。',
      },
      reached: mostPatient,
      why: {
        en: `Path.Max.Retrans ${tuning.pathMaxRetrans} gives ${mine.timeouts.length} timeouts: ${sum} = ${secs(mine.failoverMs)} s. One more allowed error adds a timeout as long as all the others together plus one, and takes ${secs(more.failoverMs)} s.`,
        ja: `Path.Max.Retrans ${tuning.pathMaxRetrans} ではタイムアウトは ${mine.timeouts.length} 回で、${sum} = ${secs(mine.failoverMs)} 秒です。エラーをもう 1 つ許すと、それまでの合計より長いタイムアウトが 1 回増え、${secs(more.failoverMs)} 秒かかります。`,
      },
      estimate: {
        unit: { en: 'errors (Path.Max.Retrans)', ja: '回（Path.Max.Retrans）' },
        value: MOST_PATIENT,
        // Zero: the sum of doubling timeouts gives the value exactly, and being one off is
        // precisely the n versus n + 1 timeouts slip this challenge is about.
        tolerance: 0,
        question: {
          en: `First, estimate: with RTO.Min at ${secs(RFC_DEFAULTS.rtoMinMs)} s, what is the largest Path.Max.Retrans with which A still moves to the secondary within ${secs(FAST_MS)} s? (The slider runs from ${PMR_MIN} to ${PMR_MAX}.)`,
          ja: `まず予想：RTO.Min ${secs(RFC_DEFAULTS.rtoMinMs)} 秒のまま、A が ${secs(FAST_MS)} 秒以内にセカンダリへ移れる最大の Path.Max.Retrans はいくつ？（スライダーは ${PMR_MIN}〜${PMR_MAX}）`,
        },
        gapLow: {
          en: `Fewer than allowed: ${MOST_PATIENT - 1} gives ${fewer.timeouts.length} timeouts, ${secs(fewer.failoverMs)} s, well within ${secs(FAST_MS)} s, and ${MOST_PATIENT} still fits: ${patientSum} = ${secs(patient.failoverMs)} s. Only ${MOST_PATIENT + 1} adds a timeout of ${secs(tooPatient.failoverMs - patient.failoverMs)} s and takes ${secs(tooPatient.failoverMs)} s.`,
          ja: `許される数より少ない値です。${MOST_PATIENT - 1} ならタイムアウトは ${fewer.timeouts.length} 回で ${secs(fewer.failoverMs)} 秒と ${secs(FAST_MS)} 秒より十分短く、${MOST_PATIENT} でもまだ収まります（${patientSum} = ${secs(patient.failoverMs)} 秒）。${MOST_PATIENT + 1} にして初めて ${secs(tooPatient.failoverMs - patient.failoverMs)} 秒のタイムアウトが増え、${secs(tooPatient.failoverMs)} 秒かかります。`,
        },
        gapHigh: {
          en: `Too many: each timeout doubles the last instead of staying at ${secs(RFC_DEFAULTS.rtoMinMs)} s (at ${secs(RFC_DEFAULTS.rtoMinMs)} s each, ${flatCount} errors would fit), and Path.Max.Retrans ${MOST_PATIENT} already means ${patient.timeouts.length} timeouts, because A moves on the timeout after the allowed errors: ${patientSum} = ${secs(patient.failoverMs)} s. ${MOST_PATIENT + 1} adds ${secs(tooPatient.failoverMs - patient.failoverMs)} s and takes ${secs(tooPatient.failoverMs)} s.`,
          ja: `多すぎます。タイムアウトは ${secs(RFC_DEFAULTS.rtoMinMs)} 秒のままではなく 1 回ごとに 2 倍になります（${secs(RFC_DEFAULTS.rtoMinMs)} 秒ずつなら ${flatCount} 回まで収まる計算です）。また A は許したエラーの次のタイムアウトで移るので、Path.Max.Retrans ${MOST_PATIENT} でもうタイムアウトは ${patient.timeouts.length} 回です。${patientSum} = ${secs(patient.failoverMs)} 秒。${MOST_PATIENT + 1} にすると ${secs(tooPatient.failoverMs - patient.failoverMs)} 秒増えて ${secs(tooPatient.failoverMs)} 秒かかります。`,
        },
        gap: {
          en: `Two terms decide it. Path.Max.Retrans counts the errors allowed, and A moves on the timeout after them, so ${MOST_PATIENT} means ${patient.timeouts.length} timeouts; and each timeout doubles the last instead of staying at ${secs(RFC_DEFAULTS.rtoMinMs)} s: ${patientSum} = ${secs(patient.failoverMs)} s. Allowing ${MOST_PATIENT + 1} adds one more timeout, of ${secs(tooPatient.failoverMs - patient.failoverMs)} s, and takes ${secs(tooPatient.failoverMs)} s.`,
          ja: `決め手は 2 つです。Path.Max.Retrans は許すエラーの回数で、A はその次のタイムアウトで移るので、${MOST_PATIENT} ならタイムアウトは ${patient.timeouts.length} 回です。そしてタイムアウトは ${secs(RFC_DEFAULTS.rtoMinMs)} 秒のままではなく 1 回ごとに 2 倍になります。${patientSum} = ${secs(patient.failoverMs)} 秒です。${MOST_PATIENT + 1} にすると ${secs(tooPatient.failoverMs - patient.failoverMs)} 秒のタイムアウトが 1 回増え、${secs(tooPatient.failoverMs)} 秒かかります。`,
        },
      },
    },
    {
      id: 'sub-second',
      goal: {
        en: `Make A move to the secondary in under ${secs(SUB_SECOND_MS)} s while still giving the primary at least ${MIN_RETRANS} errors before it is marked inactive (Path.Max.Retrans ≥ ${MIN_RETRANS}).`,
        ja: `プライマリを使用不可とみなす前に少なくとも ${MIN_RETRANS} 回のエラーを許したまま（Path.Max.Retrans ≥ ${MIN_RETRANS}）、A が ${secs(SUB_SECOND_MS)} 秒未満でセカンダリへ移るようにしてください。`,
      },
      hint: {
        en: 'Count the timeouts the smallest allowed Path.Max.Retrans needs, then ask how short the first one can be.',
        ja: '許される最小の Path.Max.Retrans で何回タイムアウトするかを数え、最初の 1 回をどこまで短くできるか考えてみてください。',
      },
      reached: subSecond,
      why: {
        en: `RTO.Min ${tuning.rtoMinMs} ms and Path.Max.Retrans ${tuning.pathMaxRetrans}: ${mine.timeouts.length} timeouts of ${mine.timeouts.map((x) => `${x.rtoMs} ms`).join(' + ')} = ${mine.failoverMs} ms. One more allowed error would take ${more.failoverMs} ms. A threshold this low also marks a healthy path inactive after a short burst of loss.`,
        ja: `RTO.Min ${tuning.rtoMinMs} ms、Path.Max.Retrans ${tuning.pathMaxRetrans} では、タイムアウトは ${mine.timeouts.length} 回で ${mine.timeouts.map((x) => `${x.rtoMs} ms`).join(' + ')} = ${mine.failoverMs} ms です。エラーをもう 1 つ許すと ${more.failoverMs} ms かかります。ここまで低いしきい値だと、短いロスだけで正常な経路も使用不可とみなされます。`,
      },
    },
  ];
}

/**
 * The head-of-line part's challenges (REQ-738): goals reached by choosing
 * which message is lost. Every `reached` and every number in `why` comes from
 * the delivery model in sctp.ts.
 */
export function sctpHolChallenges(lost: MessageId): Challenge[] {
  const others = (transport: 'sctp' | 'tcp') =>
    delayed(transport, lost).filter((id) => id !== lost);
  const sctpOthers = others('sctp');
  const tcpOthers = others('tcp');
  const rows = deliver('tcp', lost);
  const lostRow = rows.find((row) => row.id === lost)!;
  const heldText = (ids: readonly MessageId[], sep: string) =>
    ids
      .map((id) => {
        const row = rows.find((entry) => entry.id === id)!;
        return `${id} +${row.delayMs} ms`;
      })
      .join(sep);
  const sctpRows = deliver('sctp', lost);
  const sctpHeld = sctpOthers
    .map((id) => `${id} +${sctpRows.find((row) => row.id === id)!.delayMs} ms`)
    .join(', ');
  const tcpOnly = sctpOthers.length === 0 && tcpOthers.length > 0;
  const oneBehind = sctpOthers.length === 1 && lost.startsWith('B');
  return [
    {
      id: 'tcp-only',
      goal: {
        en: 'Lose a message so that SCTP hands every other message over on time, yet one TCP connection still holds at least one back.',
        ja: 'SCTP ではほかのメッセージがすべて時間どおりに渡されるのに、TCP 1 本では少なくとも 1 つが止められる、そんなメッセージを失わせてください。',
      },
      hint: {
        en: 'In SCTP a loss holds back only the later messages of its own stream. In one TCP connection it holds back every later message. Which message has no later message in its stream, but some after it overall?',
        ja: 'SCTP では、ロスが止めるのは同じストリームの後のメッセージだけです。TCP 1 本では、後に送ったすべてのメッセージを止めます。同じストリームには後のメッセージがないのに、全体では後に送ったものがあるのはどれでしょう。',
      },
      reached: tcpOnly,
      why: {
        en: `${lost} arrives ${RECOVERY_MS} ms late (${lostRow.arrivesMs} ms instead of ${lostRow.arrivesMs - RECOVERY_MS} ms). It is the last message of its stream, so SCTP holds nothing else back. One TCP connection keeps a single order, so what was sent after it waits: ${heldText(tcpOthers, ', ')}.`,
        ja: `${lost} は ${RECOVERY_MS} ms 遅れて届きます（${lostRow.arrivesMs - RECOVERY_MS} ms ではなく ${lostRow.arrivesMs} ms）。自分のストリームの最後のメッセージなので、SCTP はほかに何も止めません。TCP 1 本は順序が 1 つだけなので、後に送ったものが待たされます：${heldText(tcpOthers, '、')}。`,
      },
    },
    {
      id: 'one-behind',
      goal: {
        en: 'Lose a stream 2 message so that SCTP holds back exactly one other message.',
        ja: 'ストリーム 2 のメッセージを失わせて、SCTP が止めるほかのメッセージをちょうど 1 つにしてください。',
      },
      hint: {
        en: 'Count the stream 2 messages sent after each one.',
        ja: 'ストリーム 2 のメッセージそれぞれについて、後に送ったストリーム 2 のメッセージを数えてみましょう。',
      },
      reached: oneBehind,
      why: {
        en: `Only ${sctpOthers.join(', ')} follows ${lost} on stream 2, so SCTP holds back just it (${sctpHeld}); stream 1 does not wait. One TCP connection holds back ${tcpOthers.length}: ${heldText(tcpOthers, ', ')}.`,
        ja: `ストリーム 2 で ${lost} の後に送ったのは ${sctpOthers.join('、')} だけなので、SCTP が止めるのはそれだけです（${sctpHeld}）。ストリーム 1 は待ちません。TCP 1 本では ${tcpOthers.length} 個が止まります：${heldText(tcpOthers, '、')}。`,
      },
    },
  ];
}
