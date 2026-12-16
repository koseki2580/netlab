/**
 * The two parts of the wireless lesson that happen over time (REQ-664): joining
 * the network frame by frame, and two stations sharing one channel, predicted
 * first and then played on a time line. The numbers come from `wirelessAir`.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import {
  LESSON_CARD,
  LESSON_LABEL,
  LESSON_TEAL_BUTTON,
  LESSON_TEAL_BUTTON_DISABLED,
  lessonChoice,
  predictionMark,
} from '../components/lessonStyles';
import type { Bilingual } from '../components/LessonChallenges';
import { useT } from '../localeContext';
import {
  DIFS_US,
  JOIN_STEPS,
  SIFS_US,
  joinProgress,
  runAir,
  type AirFrame,
  type AirKind,
  type AirRun,
  type AirSettings,
  type JoinState,
} from './wirelessAir';

const STATE_WORDS: Record<JoinState, Bilingual> = {
  1: { en: '1, not authenticated', ja: '1、未認証' },
  2: { en: '2, authenticated, not associated', ja: '2、認証済み・未参加' },
  3: {
    en: '3, associated, but no keys yet: data is blocked',
    ja: '3、参加済み・鍵はまだ。データは通らない',
  },
  4: { en: '4, connected: data passes', ja: '4、接続済み。データが通る' },
};

/** The join, one frame at a time: beacon to M4. */
export function JoinPanel() {
  const t = useT();
  const [done, setDone] = useState(0);
  const { state } = joinProgress(done);
  const finished = done === JOIN_STEPS.length;
  const passed = JOIN_STEPS.slice(0, done);
  const keys = passed
    .filter((step) => step.id.startsWith('m'))
    .map((step) => step.id.toUpperCase());
  return (
    <div style={{ ...LESSON_CARD, fontSize: 13 }} data-testid="wireless-join">
      <div style={LESSON_LABEL}>{t('Joining the network', 'ネットワークに参加する')}</div>
      <p style={{ margin: '0 0 8px', lineHeight: 1.6 }}>
        {t(
          'Step through what Station A and the AP say to each other, and watch from which frame on data may pass.',
          'Station A と AP のやり取りを 1 つずつ進めて、どのフレームからデータが通るようになるかを見てください。',
        )}
      </p>
      <div data-testid="wireless-association" style={{ fontWeight: 700 }}>
        {t('State: ', '状態: ')}
        {t(STATE_WORDS[state].en, STATE_WORDS[state].ja)}
      </div>
      <div data-testid="wpa-messages">
        WPA2: {keys.length > 0 ? keys.join(' ') : t('no key exchanged yet', '鍵の交換はまだ')}
      </div>
      <ol style={{ margin: '8px 0', paddingLeft: 20, lineHeight: 1.6 }}>
        {passed.map((step) => (
          <li key={step.id} data-testid={`wireless-join-${step.id}`}>
            <strong>
              {`${t(step.name.en, step.name.ja)}${step.from === 'AP' ? t(' (AP)', '（AP）') : t(' (Station A)', '（Station A）')}: `}
            </strong>
            {t(step.says.en, step.says.ja)}
          </li>
        ))}
      </ol>
      <button
        type="button"
        data-testid="wireless-join-next"
        style={LESSON_TEAL_BUTTON}
        onClick={() => setDone(finished ? 0 : done + 1)}
      >
        {finished
          ? t('Start again', '最初から')
          : t(
              `Next frame (${done + 1} of ${JOIN_STEPS.length})`,
              `次のフレーム（${done + 1} / ${JOIN_STEPS.length}）`,
            )}
      </button>
    </div>
  );
}

const KIND: Record<AirKind, { readonly color: string; readonly name: string }> = {
  rts: { color: '#b45309', name: 'RTS' },
  cts: { color: '#7c3aed', name: 'CTS' },
  data: { color: '#0f766e', name: 'data' },
  ack: { color: '#0369a1', name: 'ACK' },
};
const LOST = '#b91c1c';
const WAIT = 'var(--netlab-border-strong)';

const ROW_NAMES = { A: 'Station A', AP: 'AP', B: 'Station B' } as const;
const ROWS = ['A', 'AP', 'B'] as const;
const PLAY_MS = 2600;
const TICK_MS = 50;

const bar = (from: number, to: number, total: number): CSSProperties => ({
  position: 'absolute',
  top: 3,
  bottom: 3,
  left: `${(100 * from) / total}%`,
  width: `${(100 * (to - from)) / total}%`,
  minWidth: 3,
});

/** The channel over time, drawn up to `now` (µs). */
function TimeLine({ run, now }: { readonly run: AirRun; readonly now: number }) {
  const t = useT();
  const total = run.endUs;
  const kinds = (['rts', 'cts', 'data', 'ack'] as const).filter((kind) =>
    run.frames.some((frame) => frame.kind === kind),
  );
  const kindName = (kind: AirKind) => (kind === 'data' ? t('data', 'データ') : KIND[kind].name);
  return (
    <div data-testid="wireless-timeline" style={{ display: 'grid', gap: 4, marginTop: 10 }}>
      {ROWS.map((row) => (
        <div
          key={row}
          style={{ display: 'grid', gridTemplateColumns: '66px minmax(0, 1fr)', gap: 6 }}
        >
          <span style={{ fontSize: 12, lineHeight: '24px' }}>{ROW_NAMES[row]}</span>
          <span
            style={{
              position: 'relative',
              height: 24,
              overflow: 'hidden',
              background: 'var(--netlab-bg-surface)',
            }}
          >
            {row === 'B' && run.bWaits && now >= run.bWaits.start ? (
              <span
                style={{
                  ...bar(run.bWaits.start, Math.min(now, run.bWaits.end), total),
                  background: WAIT,
                }}
              />
            ) : null}
            {run.frames
              .filter((frame) => frame.from === row && frame.start < now)
              .map((frame) => (
                <span
                  key={`${frame.kind}-${frame.start}`}
                  style={{
                    ...bar(frame.start, Math.min(now, frame.end), total),
                    background: frame.lost ? LOST : KIND[frame.kind].color,
                  }}
                />
              ))}
          </span>
        </div>
      ))}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 10px', fontSize: 11 }}>
        {[
          ...kinds.map((kind) => [kind, KIND[kind].color, kindName(kind)] as const),
          ...(run.bWaits ? [['wait', WAIT, t('B keeps quiet', 'B が待つ')] as const] : []),
          ...(run.collided.length > 0 && now >= total
            ? [['lost', LOST, t('overlapped: lost', '重なって失われた')] as const]
            : []),
        ].map(([id, color, label]) => (
          <span key={id}>
            <span
              aria-hidden="true"
              style={{ display: 'inline-block', width: 10, height: 10, background: color }}
            />{' '}
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

type Guess = 'wait' | 'collide' | 'queue';
const GUESSES: readonly { readonly id: Guess; readonly label: Bilingual }[] = [
  {
    id: 'wait',
    label: { en: 'B waits until A has finished', ja: 'B は A が終わるまで待つ' },
  },
  {
    id: 'queue',
    label: {
      en: 'The AP takes A’s frame first, then B’s',
      ja: 'AP が A のフレームを受け取り、そのあと B のを受け取る',
    },
  },
  {
    id: 'collide',
    label: {
      en: 'Both send at once, and the AP can read neither',
      ja: '同時に送ってしまい、AP はどちらも読めない',
    },
  },
];

function why(settings: AirSettings, run: AirRun): Bilingual {
  const b = run.frames.find((frame) => frame.of === 'B')!;
  const a = run.frames.find((frame) => frame.of === 'A' && frame.kind === 'data')!;
  if (run.delivered.length === 0) {
    const silent = settings.carrierSense
      ? {
          en: `B listened for ${DIFS_US} µs (DIFS) and heard nothing: A was sending, but out of B’s reach.`,
          ja: `B は ${DIFS_US} µs（DIFS）のあいだ聞きましたが、何も聞こえませんでした。A は送信中でしたが、B には届かないからです。`,
        }
      : {
          en: 'B did not listen to the channel before it sent.',
          ja: 'B は送る前にチャネルを聞きませんでした。',
        };
    return {
      en: `${silent.en} So B sent at ${b.start} µs, on top of A’s frame (${a.start}–${a.end} µs). At the AP the two overlap, neither can be read, and no ACK comes. A missing ACK is how both learn that they must send again.`,
      ja: `${silent.ja} そこで B は ${b.start} µs に、A のフレーム（${a.start}〜${a.end} µs）の途中で送りました。AP では 2 つが重なってどちらも読めず、ACK は返りません。ACK が来ないことで、両方とも送り直しが必要だと知ります。`,
    };
  }
  if (run.bWaits?.nav) {
    const ack = run.frames.find((frame) => frame.of === 'A' && frame.kind === 'ack')!;
    return {
      en: `A asked first with a short RTS. B cannot hear A, but it hears the AP’s CTS, which says how long the channel is taken. B sets that time as its NAV and keeps quiet until ${ack.end} µs, when A’s ACK ends. The price is an RTS and a CTS before every data frame.`,
      ja: `A はまず短い RTS で許可を求めました。B に A は聞こえませんが、AP の CTS は聞こえます。CTS には、チャネルがいつまで使われるかが書いてあります。B はその時間を NAV として覚え、A の ACK が終わる ${ack.end} µs まで黙っています。代わりに、データの前に毎回 RTS と CTS が要ります。`,
    };
  }
  return {
    en: `B heard A sending and waited. After A’s data the AP sent the ACK ${SIFS_US} µs later (SIFS), sooner than any station may start (${DIFS_US} µs, DIFS), so nothing can slip in between. Then B waited its DIFS and backoff and sent at ${b.start} µs.`,
    ja: `B は A の送信が聞こえたので待ちました。A のデータのあと、AP は ${SIFS_US} µs（SIFS）で ACK を返します。端末が送り始められる ${DIFS_US} µs（DIFS）より早いので、あいだに割り込まれません。そのあと B は DIFS とバックオフを待って、${b.start} µs に送りました。`,
  };
}

/** The whole question, the controls and the time line. */
export function AirPanel({
  carrierSense,
  onPlayed,
}: {
  readonly carrierSense: boolean;
  /** Called when a play has ended, with what was played. */
  readonly onPlayed: (settings: AirSettings | null) => void;
}) {
  const t = useT();
  const [guess, setGuess] = useState<Guess | null>(null);
  const [answered, setAnswered] = useState(false);
  const [bHearsA, setBHearsA] = useState(false);
  const [rtsCts, setRtsCts] = useState(false);
  const [played, setPlayed] = useState<AirSettings | null>(null);
  const [now, setNow] = useState(0);
  const run = played ? runAir(played) : null;
  const ended = run !== null && now >= run.endUs;
  const playing = run !== null && !ended;

  const play = (next: Partial<AirSettings> = {}) => {
    const settings = { bHearsA, rtsCts, carrierSense, ...next };
    const still =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    onPlayed(null);
    setPlayed(settings);
    setNow(still ? runAir(settings).endUs : 0);
  };

  useEffect(() => {
    if (!playing || !run) return undefined;
    const timer = window.setTimeout(
      () => setNow((at) => Math.min(run.endUs, at + (run.endUs * TICK_MS) / PLAY_MS)),
      TICK_MS,
    );
    return () => window.clearTimeout(timer);
  });
  useEffect(() => {
    if (ended && played) {
      setAnswered(true);
      onPlayed(played);
    }
    // `onPlayed` only reports; a new identity must not report again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ended, played]);

  // Turning the rule off or on (below) plays the same stations again.
  const [sensed, setSensed] = useState(carrierSense);
  useEffect(() => {
    if (sensed === carrierSense) return;
    setSensed(carrierSense);
    play({ carrierSense });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carrierSense]);

  const ready = guess !== null;
  const verdict = ended && played && run ? why(played, run) : null;
  const frameWords = (frame: AirFrame) =>
    `${frame.start}–${frame.end} µs ${ROW_NAMES[frame.from]}: ${
      frame.kind === 'data' ? t('data', 'データ') : KIND[frame.kind].name
    }${frame.lost ? t(' (lost)', '（失われた）') : ''}`;

  return (
    <div
      style={{ ...LESSON_CARD, fontSize: 13 }}
      data-testid="wireless-csma"
      data-broken={String(!carrierSense)}
    >
      <div style={LESSON_LABEL}>
        {t('Two stations, one channel (CSMA/CA)', '2 台で 1 つのチャネル（CSMA/CA）')}
      </div>
      <p style={{ margin: '0 0 8px', lineHeight: 1.6 }}>
        {t(
          'Before it sends, a station listens, and while it hears someone it waits. Station A starts a frame to the AP; while it is on the air, Station B also gets a frame to send. The AP hears both, but A and B are too far apart to hear each other.',
          '端末は送る前にチャネルを聞き、だれかの送信が聞こえる間は待ちます。Station A が AP へフレームを送り始め、その途中で Station B にも送るフレームができました。AP には両方が聞こえますが、A と B は離れていて、互いには聞こえません。',
        )}
      </p>
      <p style={{ margin: '0 0 6px', fontWeight: 700 }}>
        {t('What happens?', 'どうなるでしょう？')}
      </p>
      <div
        role="radiogroup"
        aria-label={t('What happens?', 'どうなるでしょう？')}
        style={{ display: 'grid', gap: 6 }}
      >
        {GUESSES.map((option) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={guess === option.id}
            data-testid={`wireless-air-guess-${option.id}`}
            disabled={answered || playing}
            onClick={() => setGuess(option.id)}
            style={{ ...lessonChoice(guess === option.id), textAlign: 'left' }}
          >
            {predictionMark(option.id, guess, 'collide', answered)}
            {t(option.label.en, option.label.ja)}
          </button>
        ))}
      </div>
      {answered ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
          {(
            [
              ['hidden-node-toggle', bHearsA, setBHearsA, t('B hears A', 'B に A が聞こえる')],
              ['wireless-rts-cts', rtsCts, setRtsCts, t('Use RTS/CTS', 'RTS/CTS を使う')],
            ] as const
          ).map(([testId, on, set, label]) => (
            <button
              key={testId}
              type="button"
              role="switch"
              aria-checked={on}
              data-testid={testId}
              disabled={playing}
              onClick={() => set(!on)}
              style={lessonChoice(on)}
            >
              {on ? '✓ ' : ''}
              {label}
            </button>
          ))}
        </div>
      ) : null}
      <button
        type="button"
        data-testid="wireless-air-play"
        disabled={!ready || playing}
        style={{
          ...(ready && !playing ? LESSON_TEAL_BUTTON : LESSON_TEAL_BUTTON_DISABLED),
          marginTop: 10,
        }}
        onClick={() => play()}
      >
        {playing
          ? t('On the air…', '送信中…')
          : ready
            ? t('Play the air', '電波のようすを再生')
            : t('Predict first', '先に予想を選んでください')}
      </button>
      {!carrierSense ? (
        <p
          data-testid="wireless-rule-off"
          style={{ margin: '8px 0 0', fontWeight: 700, color: 'var(--netlab-accent-red)' }}
        >
          {t(
            'Rule off: stations send without listening to the channel first. Turn “B hears A” on and off and play again to compare.',
            '規則なし：端末は送信の前にチャネルを聞きません。「B に A が聞こえる」を切り替え、再生し直して見比べてください。',
          )}
        </p>
      ) : null}
      {run ? <TimeLine run={run} now={now} /> : null}
      {verdict && run ? (
        <div
          role="status"
          data-testid="wireless-air-verdict"
          style={{ marginTop: 8, lineHeight: 1.7 }}
        >
          <strong data-testid="hidden-node">
            {run.collided.length > 0
              ? t('Collision: Station A, Station B. ', '衝突: Station A, Station B。')
              : t('No collision: both frames arrive. ', '衝突なし。どちらのフレームも届きます。')}
          </strong>
          {t(verdict.en, verdict.ja)}
          <details style={{ marginTop: 6 }}>
            <summary style={{ cursor: 'pointer' }}>
              {t('Every frame, in order', 'すべてのフレームを順に')}
            </summary>
            <ol data-testid="wireless-air-frames" style={{ margin: '4px 0', paddingLeft: 20 }}>
              {[...run.frames]
                .sort((x, y) => x.start - y.start)
                .map((frame) => (
                  <li key={`${frame.from}-${frame.start}`}>{frameWords(frame)}</li>
                ))}
            </ol>
          </details>
          <div style={{ marginTop: 6, fontSize: 12, color: 'var(--netlab-text-secondary)' }}>
            {t(
              'Simplified: OFDM times at 2.4 GHz (a 1500-byte frame at 54 Mb/s takes about 248 µs), the station that waited always backs off 3 slots of 9 µs, and a lost frame is not sent again here.',
              '簡略化しています。時間は 2.4 GHz の OFDM のもの（54 Mb/s の 1500 バイトのフレームは約 248 µs）です。待った端末のバックオフは常に 9 µs × 3 スロットとし、失われたフレームの再送は省いています。',
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
