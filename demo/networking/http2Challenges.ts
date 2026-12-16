/**
 * Challenges for the HTTP/2 lesson (REQ-449, estimate per REQ-450): the
 * learner finds the segment whose loss holds back one stream, and the latest
 * one whose loss still holds back all four. Judged only on a loss that was
 * played (REQ-651), from the model's order of DATA frames.
 */
import type { Challenge } from '../components/LessonChallenges';
import { H2_SEGMENTS, H2_STREAMS, waitingStreams } from './http2Loss';

/** The latest segment whose loss still holds back every stream. */
const latestForAll = () =>
  H2_SEGMENTS.filter((s) => waitingStreams(s.number).length === H2_STREAMS.length).length;

/** `lost` is the segment lost on the last run that played to its end, or null. */
export function http2Challenges(lost: number | null): Challenge[] {
  const waiting = lost === null ? [] : waitingStreams(lost);
  const latest = latestForAll();
  return [
    {
      id: 'one-waits',
      goal: {
        en: 'Lose a segment so that only one of the four streams waits.',
        ja: '4 本のうち 1 本だけが待つように、失うセグメントを選んでください。',
      },
      hint: {
        en: 'Every segment behind the gap is held too. Which segment has nothing of another stream behind it?',
        ja: '穴より後ろのセグメントも、すべて引き止められます。後ろにほかのストリームのデータがないセグメントはどれでしょう？',
      },
      reached: waiting.length === 1,
      why: {
        en: `Segment ${lost} is the last one sent, so nothing is behind the gap. Only stream ${waiting.join(', ')} waits, and it waits for its own data. The harm HTTP/2 over TCP does depends on how much was already on its way behind the lost segment.`,
        ja: `セグメント ${lost} は最後に送られるので、穴の後ろには何もありません。待つのはストリーム ${waiting.join('・')} だけで、それも自分のデータを待っているだけです。TCP の上の HTTP/2 が受ける影響は、失われたセグメントの後ろにどれだけ送られていたかで決まります。`,
      },
    },
    {
      id: 'latest-for-all',
      goal: {
        en: 'Find the latest segment whose loss still makes all four streams wait, and lose it.',
        ja: '失うと 4 本すべてが待つセグメントのうち、いちばん後ろのものを見つけて失わせてください。',
      },
      hint: {
        en: 'A stream is safe only if its last DATA frame came before the gap. Whose last frame comes first?',
        ja: 'ストリームが待たずに済むのは、最後の DATA フレームが穴より前にあるときだけです。最後のフレームがいちばん早く来るのはどのストリームでしょう？',
      },
      reached: lost === latest,
      why: {
        en: `With segment ${latest} lost, stream ${H2_SEGMENTS[latest - 1]!.streamId} is missing its last frame and the last frames of the others are behind the gap, so all ${H2_STREAMS.length} wait. One segment later, stream ${H2_SEGMENTS[latest - 1]!.streamId} would have been whole.`,
        ja: `セグメント ${latest} を失うと、ストリーム ${H2_SEGMENTS[latest - 1]!.streamId} は最後のフレームが欠け、ほかのストリームの最後のフレームは穴の後ろにあるので、${H2_STREAMS.length} 本すべてが待ちます。もう 1 つ後ろなら、ストリーム ${H2_SEGMENTS[latest - 1]!.streamId} はそろっていました。`,
      },
      estimate: {
        question: {
          en: 'Which segment, 1 to 8, is the latest whose loss makes all four streams wait?',
          ja: '失うと 4 本すべてが待つ、いちばん後ろのセグメントは 1〜8 の何番でしょうか？',
        },
        unit: { en: '(segment number)', ja: '番' },
        value: latest,
        tolerance: 0,
        gap: {
          en: `It is segment ${latest}. The streams take turns, 1, 3, 5, 7, 1, 3, 5, 7, so each one’s last frame is in segments 5 to 8. Every stream still needs something from segment ${latest} or behind it.`,
          ja: `答えは ${latest} 番です。ストリームは 1・3・5・7・1・3・5・7 と交代で送られるので、それぞれの最後のフレームは 5〜8 番にあります。どのストリームも、${latest} 番かその後ろのものをまだ必要としています。`,
        },
      },
    },
  ];
}
