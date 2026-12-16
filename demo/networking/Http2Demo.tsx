import { useEffect, useState } from 'react';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { LessonChallenges } from '../components/LessonChallenges';
import {
  LESSON_CARD,
  LESSON_LABEL,
  LESSON_TEAL_BUTTON,
  LESSON_TEAL_BUTTON_DISABLED,
  lessonChoice,
} from '../components/lessonStyles';
import { http2Challenges } from './http2Challenges';
import {
  H2_SEGMENTS,
  H2_STREAMS,
  PLAY_END,
  playAt,
  waitingStreams,
  type SegmentState,
} from './http2Loss';

const STEP_MS = 700;

const SEGMENT_COLORS: Record<SegmentState, string> = {
  'not-sent': 'var(--netlab-border-strong)',
  handed: 'var(--netlab-accent-green)',
  lost: 'var(--netlab-accent-red)',
  held: 'var(--netlab-accent-yellow)',
};

const TEXT = { fontSize: 13, lineHeight: 1.7 } as const;

export default function Http2Demo() {
  return (
    <DemoShell
      title="HTTP/2 Multiplexing"
      desc="Lose one TCP segment of four interleaved responses, and see which of them wait."
    >
      <Http2DemoInner />
    </DemoShell>
  );
}

function Http2DemoInner() {
  const t = useT();
  const [lost, setLost] = useState<number | null>(null);
  const [guess, setGuess] = useState<ReadonlySet<number>>(new Set());
  /** null: not run. Otherwise how many segments have been sent; PLAY_END once the resend arrived. */
  const [step, setStep] = useState<number | null>(null);
  const [played, setPlayed] = useState(false);

  const playing = step !== null && step < PLAY_END;
  const done = step === PLAY_END;
  useEffect(() => {
    if (!playing) return undefined;
    const timer = setTimeout(() => setStep((now) => (now ?? 0) + 1), STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, step]);
  useEffect(() => {
    if (done) setPlayed(true);
  }, [done]);

  const scene = playAt(lost ?? PLAY_END, step ?? 0);
  const waiting = lost === null ? [] : waitingStreams(lost);
  const right = guess.size === waiting.length && waiting.every((id) => guess.has(id));
  const ready = lost !== null && guess.size > 0;
  const names = (ids: readonly number[]) => ids.join(t(', ', '・'));
  const through = H2_STREAMS.map((s) => s.id).filter((id) => !waiting.includes(id));

  const segmentWord: Record<SegmentState, string> = {
    'not-sent': t('not sent yet', 'まだ送っていない'),
    handed: t('handed to HTTP/2', 'HTTP/2 に渡した'),
    lost: t('lost', '失われた'),
    held: t('arrived, held by TCP', '届いたが TCP が保留'),
  };

  return (
    <main
      data-lesson-grid=""
      // Rows as tall as their content: stacked on a phone, they overlapped.
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr) 400px',
        gridAutoRows: 'max-content',
        gap: 16,
      }}
    >
      <section
        style={{ display: 'grid', gap: 12, alignContent: 'start', minWidth: 0 }}
        aria-label={t('HTTP/2 over one TCP connection', '1 本の TCP 接続の上の HTTP/2')}
      >
        <div data-testid="lesson-brief" style={{ ...LESSON_CARD, ...TEXT }}>
          <strong style={{ fontSize: 15 }}>
            {t(
              'Four responses share one TCP connection. What does one loss do?',
              '4 つの応答が 1 本の TCP 接続を共有します。1 つ失われるとどうなるでしょう？',
            )}
          </strong>
          <div>
            {t(
              'HTTP/2 cuts each response into DATA frames and sends the streams in turn, so no response has to wait for another to finish. Here each frame travels in a TCP segment of its own. TCP knows nothing of streams: it hands the bytes to HTTP/2 strictly in the order they were sent.',
              'HTTP/2 は応答を DATA フレームに分け、ストリームを交代で送ります。だから、ほかの応答が終わるのを待つ必要がありません。ここでは、フレーム 1 つが TCP セグメント 1 つで運ばれます。TCP はストリームを知りません。バイトを、送られた順番どおりに HTTP/2 へ渡すだけです。',
            )}
          </div>
        </div>

        <div style={LESSON_CARD}>
          <div style={LESSON_LABEL}>
            {t(
              '1. Which segment does the network lose?',
              '1. ネットワークはどのセグメントを失う？',
            )}
          </div>
          <div
            role="radiogroup"
            aria-label={t('Segment to lose', '失うセグメント')}
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(76px, 1fr))',
              gap: 8,
            }}
          >
            {scene.segments.map((segment) => (
              <button
                key={segment.number}
                type="button"
                role="radio"
                aria-checked={lost === segment.number}
                disabled={step !== null}
                data-testid={`h2-segment-${segment.number}`}
                data-state={segment.state}
                onClick={() => setLost(segment.number)}
                style={{
                  ...lessonChoice(step === null && lost === segment.number),
                  ...(step === null
                    ? {}
                    : {
                        color: 'var(--netlab-text-primary)',
                        border: `2px solid ${SEGMENT_COLORS[segment.state]}`,
                        cursor: 'default',
                      }),
                  padding: '6px 4px',
                  fontSize: 12,
                  minHeight: 76,
                }}
              >
                <div style={{ fontSize: 15 }}>
                  {lost === segment.number ? '✗ ' : ''}
                  {segment.number}
                </div>
                <div>
                  {t('stream', 'ストリーム')} {segment.streamId}
                </div>
                {step === null ? (
                  segment.last ? (
                    <div>{t('(its last)', '（最後）')}</div>
                  ) : null
                ) : (
                  <div style={{ fontSize: 11 }}>{segmentWord[segment.state]}</div>
                )}
              </button>
            ))}
          </div>
          <div style={{ marginTop: 6, fontSize: 12, color: 'var(--netlab-text-secondary)' }}>
            {t('Sent from left to right, 1 first.', '左から順に、1 番から送られます。')}
          </div>
        </div>

        <div style={LESSON_CARD}>
          <div style={LESSON_LABEL}>
            {t(
              '2. Predict: which streams have to wait for the resend?',
              '2. 予想：再送を待つことになるストリームはどれ？',
            )}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
            {H2_STREAMS.map((stream) => (
              <button
                key={stream.id}
                type="button"
                aria-pressed={guess.has(stream.id)}
                disabled={step !== null}
                data-testid={`h2-guess-${stream.id}`}
                style={lessonChoice(guess.has(stream.id))}
                onClick={() =>
                  setGuess((now) => {
                    const next = new Set(now);
                    if (!next.delete(stream.id)) next.add(stream.id);
                    return next;
                  })
                }
              >
                {done
                  ? waiting.includes(stream.id)
                    ? '✓ '
                    : guess.has(stream.id)
                      ? '✗ '
                      : ''
                  : guess.has(stream.id)
                    ? '✓ '
                    : ''}
                {t('Stream', 'ストリーム')} {stream.id} ({stream.path})
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {done ? (
              <button
                type="button"
                data-testid="h2-again"
                style={LESSON_TEAL_BUTTON}
                onClick={() => {
                  setStep(null);
                  setLost(null);
                  setGuess(new Set());
                }}
              >
                {t('Lose another segment', '別のセグメントを失わせる')}
              </button>
            ) : (
              <button
                type="button"
                data-testid="h2-run"
                disabled={!ready || playing}
                style={ready && !playing ? LESSON_TEAL_BUTTON : LESSON_TEAL_BUTTON_DISABLED}
                onClick={() => setStep(0)}
              >
                {playing
                  ? t('Sending…', '送信中…')
                  : ready
                    ? t('Send the eight segments', '8 つのセグメントを送る')
                    : t(
                        'Choose a segment, then the streams',
                        'セグメントとストリームを選んでください',
                      )}
              </button>
            )}
            {playing ? (
              <button
                type="button"
                data-testid="h2-skip"
                style={lessonChoice(false)}
                onClick={() => setStep(PLAY_END)}
              >
                {t('Show the end now', '最後まで今すぐ表示')}
              </button>
            ) : null}
          </div>
          {done && lost !== null ? (
            <div
              role="status"
              data-testid="h2-verdict"
              data-right={String(right)}
              style={{ ...TEXT, marginTop: 10 }}
            >
              <strong>
                {right
                  ? t('As you predicted. ', '予想どおりです。')
                  : t('Not what you predicted. ', '予想とちがいました。')}
              </strong>
              {waiting.length > 1
                ? t(
                    `Segment ${lost} carried data of stream ${H2_SEGMENTS[lost - 1]!.streamId} only, yet ${waiting.length} of 4 streams waited (${names(waiting)}). TCP handed on what came before the gap and held everything behind it, whichever stream it belonged to, until segment ${lost} was sent again. This is head-of-line blocking in TCP.`,
                    `セグメント ${lost} が運んでいたのはストリーム ${H2_SEGMENTS[lost - 1]!.streamId} のデータだけなのに、4 本のうち ${waiting.length} 本（${names(waiting)}）が待ちました。TCP は穴より前だけを渡し、穴より後ろはどのストリームのものでも、セグメント ${lost} が再送されるまで保留したからです。これが TCP の先頭ブロッキング（HOL ブロッキング）です。`,
                  )
                : t(
                    `Segment ${lost} was the last one, with nothing behind it, so only its own stream ${names(waiting)} waited for the resend.`,
                    `セグメント ${lost} は最後のセグメントで、後ろに何もありません。だから再送を待ったのは、そのデータの持ち主のストリーム ${names(waiting)} だけです。`,
                  )}{' '}
              {through.length > 0
                ? t(
                    `Stream ${names(through)} completed at once: all of its data came before the gap.`,
                    `ストリーム ${names(through)} は、データがすべて穴より前にあったので、待たずに完了しました。`,
                  )
                : t(
                    'No stream had all its data before the gap.',
                    '穴より前にデータがそろっていたストリームはありませんでした。',
                  )}
            </div>
          ) : null}
        </div>

        {played ? (
          <LessonChallenges
            lessonId="http2"
            challenges={http2Challenges(done ? lost : null)}
            pending={playing}
          />
        ) : null}
      </section>

      <aside
        style={{ display: 'grid', gap: 12, alignContent: 'start', minWidth: 0 }}
        aria-label={t('What HTTP/2 has received', 'HTTP/2 が受け取ったもの')}
      >
        <div style={LESSON_CARD}>
          <div style={LESSON_LABEL}>{t('The four responses', '4 つの応答')}</div>
          <div style={{ display: 'grid', gap: 8, ...TEXT }}>
            {scene.streams.map((stream) => (
              <div
                key={stream.id}
                data-testid={`h2-stream-${stream.id}`}
                data-state={stream.state}
                data-waited={String(stream.waited)}
              >
                {t('Stream', 'ストリーム')} {stream.id} ({stream.path}):{' '}
                <strong>
                  {stream.state === 'not-sent'
                    ? t('nothing received yet', 'まだ何も受け取っていない')
                    : stream.state === 'receiving'
                      ? t('receiving', '受信中')
                      : stream.state === 'waiting'
                        ? t('waiting for the resend', '再送を待っている')
                        : stream.waited
                          ? t('complete, after waiting for the resend', '完了（再送を待ったあと）')
                          : t('complete, without waiting', '完了（待たずに）')}
                </strong>
              </div>
            ))}
          </div>
        </div>
        <div style={LESSON_CARD}>
          <div style={LESSON_LABEL}>{t('What went on the wire', 'ネットワークに流れたもの')}</div>
          <ol data-testid="h2-wire" style={{ ...TEXT, margin: 0, paddingLeft: 22 }}>
            {scene.segments
              .filter((segment) => segment.state !== 'not-sent')
              .map((segment) => (
                <li key={segment.number}>
                  {t(`DATA, stream ${segment.streamId}`, `DATA、ストリーム ${segment.streamId}`)}
                  {segment.number === lost ? t(' (lost)', '（失われた）') : ''}
                </li>
              ))}
            {done && lost !== null ? (
              <li>
                {t(
                  `DATA, stream ${H2_SEGMENTS[lost - 1]!.streamId} again (TCP’s resend of segment ${lost})`,
                  `DATA、ストリーム ${H2_SEGMENTS[lost - 1]!.streamId} をもう一度（TCP によるセグメント ${lost} の再送）`,
                )}
              </li>
            ) : null}
          </ol>
          {step === null ? (
            <div style={TEXT}>
              {t(
                'The requests (HEADERS) have arrived; the server is about to answer.',
                '要求（HEADERS）は届いています。サーバはこれから応答を送ります。',
              )}
            </div>
          ) : null}
        </div>
        {played ? (
          <div data-testid="h2-next" style={{ ...LESSON_CARD, ...TEXT }}>
            {t(
              'The next lesson sends the same four requests over HTTP/3. There the responses go one after another instead of taking turns, so the counts for HTTP/2 differ from these; the rule, everything behind the gap waits, is the same.',
              '次のレッスンでは、同じ 4 つの要求を HTTP/3 で送ります。そちらでは応答を交代ではなく 1 つずつ順に送るので、HTTP/2 で待つ本数はここと違います。「穴より後ろはすべて待つ」という規則は同じです。',
            )}
          </div>
        ) : null}
      </aside>
    </main>
  );
}
