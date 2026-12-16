import { useMemo, useState } from 'react';
import { LessonChallenges } from '../components/LessonChallenges';
import { RuleBreak } from '../components/RuleBreak';
import {
  LESSON_CARD,
  LESSON_LABEL,
  LESSON_TEAL_BUTTON,
  LESSON_TEAL_BUTTON_DISABLED,
  lessonChoice,
  predictionMark,
} from '../components/lessonStyles';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import {
  COUNTER_PATH,
  POLL_S,
  SAMPLE_S,
  SECONDS,
  STATUS_PATH,
  peak,
  polledStatus,
  readings,
  statusChanges,
  type Reading,
} from './telemetry';
import { SAMPLE_CHOICES, telemetryChallenges } from './telemetryChallenges';
import { PredictAndSend } from './PredictAndSend';
import { telemetryRuleBreak } from './telemetryRuleBreak';

type Answer = 'full' | 'fifth' | 'flat';
const ANSWERS: readonly Answer[] = ['full', 'fifth', 'flat'];

const W = 360;
const H = 100;

/** A card that may shrink below its content's width, so a long path line scrolls inside it. */
const CARD = { ...LESSON_CARD, minWidth: 0 };

/** Utilisation readings as bars across the ten minutes. */
function Bars({
  series,
  label,
  testId,
}: {
  series: readonly Reading[];
  label: string;
  testId: string;
}) {
  const interval = SECONDS / series.length;
  const width = (W * interval) / SECONDS;
  return (
    <svg
      data-testid={testId}
      data-peak={peak(series)}
      viewBox={`-34 -6 ${W + 40} ${H + 24}`}
      style={{ width: '100%', maxWidth: 480 }}
      role="img"
      aria-label={label}
    >
      {[0, 50, 100].map((pct) => {
        const y = H - (pct / 100) * H;
        return (
          <g key={pct}>
            <line x1={0} x2={W} y1={y} y2={y} stroke="var(--netlab-border)" />
            <text
              x={-6}
              y={y + 4}
              textAnchor="end"
              fontSize={11}
              fill="var(--netlab-text-secondary)"
            >
              {`${pct} %`}
            </text>
          </g>
        );
      })}
      {series.map((reading) => {
        const height = (reading.utilPct / 100) * H;
        return (
          <rect
            key={reading.at}
            x={((reading.at - interval) / SECONDS) * W + 0.5}
            y={H - height}
            width={Math.max(1, width - 1)}
            height={height}
            fill="var(--netlab-accent-cyan)"
          />
        );
      })}
      {[0, 5, 10].map((minute) => (
        <text
          key={minute}
          x={(minute * 60 * W) / SECONDS}
          y={H + 16}
          textAnchor="middle"
          fontSize={11}
          fill="var(--netlab-text-secondary)"
        >
          {`${minute}:00`}
        </text>
      ))}
    </svg>
  );
}

/** The lesson, inside DemoShell so it reads the page's language (L023). */
function TelemetryLesson() {
  const t = useT();
  const [guess, setGuess] = useState<Answer | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [outageShown, setOutageShown] = useState(false);
  const [sampleS, setSampleS] = useState<number>(SAMPLE_S);
  // REQ-451: the SAMPLE interval the learner had before the 64-bit counter rule was turned off; null while it is on.
  const [beforeBreak, setBeforeBreak] = useState<number | null>(null);
  const broken = beforeBreak !== null;
  const bits = broken ? 32 : 64;
  const ruleBreak = telemetryRuleBreak();
  const poll = useMemo(() => readings(POLL_S, bits), [bits]);
  // The reveal speaks of the lesson as it is, with the rule on.
  const pollTruth = useMemo(() => readings(POLL_S), []);
  const stream = useMemo(() => readings(SAMPLE_S), []);
  const sampled = useMemo(() => readings(sampleS, bits), [sampleS, bits]);
  // Turning the rule off shows the 10-second stream the question asks about;
  // restoring it returns the learner's own interval.
  const breakRule = (off: boolean) => {
    if (off) {
      setBeforeBreak(sampleS);
      setSampleS(SAMPLE_S);
    } else if (beforeBreak !== null) {
      setSampleS(beforeBreak);
      setBeforeBreak(null);
    }
  };
  const truth: Answer = 'fifth';
  const clock = (at: number) => `${Math.floor(at / 60)}:${String(at % 60).padStart(2, '0')}`;
  const answerName = (answer: Answer) =>
    ({
      full: t('About 100 %', '100 % くらい'),
      fifth: t('About 20 %', '20 % くらい'),
      flat: t('15 %, the same as always', 'いつもと同じ 15 %'),
    })[answer];

  return (
    <div
      style={{
        maxWidth: 820,
        margin: '0 auto',
        padding: 16,
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr)',
        alignContent: 'start',
        gap: 12,
        overflowY: 'auto',
        height: '100%',
        boxSizing: 'border-box',
      }}
    >
      <div style={CARD}>
        <div style={LESSON_LABEL}>{t('Streaming telemetry', 'ストリーミングテレメトリ')}</div>
        <p style={{ margin: 0, lineHeight: 1.7 }}>
          {t(
            'Monitoring reads an interface’s octet counter twice and divides the difference by the time between: that is the link’s utilisation over the interval. SNMP pollers commonly ask every five minutes. Streaming telemetry (gNMI with OpenConfig paths) lets the router push: a SAMPLE subscription every few seconds, and ON_CHANGE the moment a state changes.',
            '監視は、インターフェースのオクテットカウンタを 2 回読み、その差を間の時間で割ります。これがその間の回線の使用率です。SNMP の監視は 5 分ごとに問い合わせる設定がよく使われます。ストリーミングテレメトリ（OpenConfig のパスを使う gNMI）では、ルータの側から送ってきます。数秒ごとの SAMPLE と、状態が変わった瞬間の ON_CHANGE です。',
          )}
        </p>
        <pre
          data-testid="telemetry-subscription"
          style={{
            margin: '8px 0 0',
            padding: 8,
            fontSize: 12,
            overflowX: 'auto',
            maxWidth: '100%',
            background: 'var(--netlab-bg-surface)',
            borderRadius: 6,
          }}
        >
          {`subscribe:\n  mode: STREAM\n  - path: ${COUNTER_PATH}\n    mode: SAMPLE  sample_interval: ${SAMPLE_S}s\n  - path: ${STATUS_PATH}\n    mode: ON_CHANGE`}
        </pre>
      </div>

      <div style={CARD} data-testid="telemetry-predict">
        <div style={LESSON_LABEL}>{t('Predict first', 'まず予想')}</div>
        <p style={{ margin: '0 0 8px', lineHeight: 1.7 }}>
          {t(
            'The link carries a steady 15 %. At 2:10 a 20-second burst fills it to 100 %, and users complain. What is the highest point on the five-minute SNMP graph?',
            '回線はふだん 15 % です。2:10 から 20 秒間、通信が回線を 100 % まで埋め、利用者から苦情が来ました。5 分ごとの SNMP のグラフの最高値は？',
          )}
        </p>
        <div
          role="radiogroup"
          aria-label={t('Your prediction', '予想')}
          style={{ display: 'grid', gap: 6 }}
        >
          {ANSWERS.map((answer) => (
            <button
              key={answer}
              type="button"
              role="radio"
              aria-checked={guess === answer}
              data-testid={`telemetry-guess-${answer}`}
              disabled={revealed}
              onClick={() => setGuess(answer)}
              style={{ ...lessonChoice(guess === answer), textAlign: 'left' }}
            >
              {predictionMark(answer, guess, truth, revealed)}
              {answerName(answer)}
            </button>
          ))}
        </div>
        {revealed ? (
          <p
            data-testid="telemetry-reveal"
            data-right={String(guess === truth)}
            role="status"
            style={{ margin: '8px 0 0', lineHeight: 1.7 }}
          >
            <strong>
              {guess === truth
                ? t('As you predicted. ', '予想どおりです。')
                : t('Not what you predicted. ', '予想とちがいました。')}
            </strong>
            {t(
              `${peak(pollTruth)} %: twenty seconds of 100 % spread over three hundred look like a slightly busy five minutes. The ten-second stream shows the burst at ${peak(stream)} %.`,
              `${peak(pollTruth)} % です。20 秒間の 100 % も、300 秒で均すと「少し混んだ 5 分間」にしか見えません。10 秒ごとのストリームには、${peak(stream)} % の山がそのまま出ます。`,
            )}
          </p>
        ) : (
          <button
            type="button"
            data-testid="telemetry-reveal-button"
            disabled={!guess}
            style={{ ...(guess ? LESSON_TEAL_BUTTON : LESSON_TEAL_BUTTON_DISABLED), marginTop: 8 }}
            onClick={() => setRevealed(true)}
          >
            {guess
              ? t('Show both graphs', '2 つのグラフを見る')
              : t('Predict first', '先に予想を選んでください')}
          </button>
        )}
      </div>

      {revealed ? (
        <div style={CARD} data-testid="telemetry-graphs" data-broken={String(broken)}>
          {broken ? (
            <p
              data-testid="telemetry-rule-off"
              style={{
                margin: '0 0 6px',
                fontSize: 13,
                fontWeight: 700,
                color: 'var(--netlab-accent-red)',
              }}
            >
              {t(
                `Rule off: the octet counter is 32 bits and goes back to 0 after 4,294,967,295 bytes. The five-minute poll now reads ${poll.map((r) => `${r.utilPct} %`).join(', ')}. The SAMPLE interval is locked at ${SAMPLE_S} s until the rule is restored.`,
                `規則なし：オクテットカウンタが 32 ビットで、4,294,967,295 バイトの次は 0 に戻ります。5 分ごとの値は ${poll.map((r) => `${r.utilPct} %`).join('、')} になりました。規則を元に戻すまで SAMPLE の間隔は ${SAMPLE_S} 秒のままです。`,
              )}
            </p>
          ) : null}
          <div style={LESSON_LABEL}>
            {t(`SNMP, every ${POLL_S / 60} minutes`, `SNMP（${POLL_S / 60} 分ごと）`)}
          </div>
          <Bars
            series={poll}
            testId="telemetry-poll"
            label={t(
              `Five-minute readings: at most ${peak(poll)} %`,
              `5 分ごとの値：最大 ${peak(poll)} %`,
            )}
          />
          <div style={{ ...LESSON_LABEL, marginTop: 8, textTransform: 'none' }}>
            {t(`gNMI SAMPLE, every ${sampleS} seconds`, `gNMI の SAMPLE（${sampleS} 秒ごと）`)}
          </div>
          <div
            role="radiogroup"
            aria-label={t('SAMPLE interval', 'SAMPLE の間隔')}
            style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '4px 0' }}
          >
            {SAMPLE_CHOICES.map((choice) => (
              <button
                key={choice}
                type="button"
                role="radio"
                aria-checked={sampleS === choice}
                data-testid={`telemetry-interval-${choice}`}
                disabled={broken}
                onClick={() => setSampleS(choice)}
                style={{ ...lessonChoice(sampleS === choice), minHeight: 44 }}
              >
                {t(`${choice} s`, `${choice} 秒`)}
              </button>
            ))}
          </div>
          <Bars
            series={sampled}
            testId="telemetry-stream"
            label={t(
              `${sampleS}-second readings: at most ${peak(sampled)} %`,
              `${sampleS} 秒ごとの値：最大 ${peak(sampled)} %`,
            )}
          />
        </div>
      ) : null}

      {revealed ? (
        <RuleBreak
          id={ruleBreak.id}
          rule={ruleBreak.rule}
          question={ruleBreak.question}
          options={ruleBreak.options}
          answer={ruleBreak.answer}
          broken={broken}
          onBreak={breakRule}
          showTestId="telemetry-graphs"
          withRule={ruleBreak.withRule}
          withoutRule={ruleBreak.withoutRule}
          protects={ruleBreak.protects}
        />
      ) : null}

      {revealed ? (
        <LessonChallenges
          lessonId="telemetry"
          challenges={telemetryChallenges(beforeBreak ?? sampleS)}
        />
      ) : null}

      {revealed ? (
        <PredictAndSend
          prefix="telemetry-outage"
          questions={[
            {
              id: 'polls',
              question: {
                en: `Later, at 6:40, the link went down for 30 seconds. SNMP polls its status at 5:00 and 10:00. What does the SNMP record show of the outage?`,
                ja: `そのあと 6:40 に、回線が 30 秒間落ちました。SNMP は 5:00 と 10:00 に状態を問い合わせます。SNMP の記録に、この障害はどう残る？`,
              },
              options: [
                {
                  id: 'nothing',
                  label: { en: 'Nothing: it reads UP both times', ja: '残らない。2 回とも UP' },
                },
                {
                  id: 'late',
                  label: { en: 'DOWN at 10:00, the next poll', ja: '次の 10:00 に DOWN' },
                },
                {
                  id: 'both',
                  label: { en: 'DOWN at 6:40, UP at 7:10', ja: '6:40 に DOWN、7:10 に UP' },
                },
              ],
              answer: polledStatus().every((poll) => poll.status === 'UP') ? 'nothing' : 'late',
            },
            {
              id: 'stream',
              question: {
                en: 'And how many messages does the ON_CHANGE subscription send about it?',
                ja: 'では、ON_CHANGE の購読がこの障害について送る通知は何件？',
              },
              options: [1, 2, 3].map((count) => ({
                id: String(count),
                label: {
                  en: count === 3 ? '3, one every 10 seconds' : String(count),
                  ja: count === 3 ? '3 件（10 秒ごとに 1 件）' : `${count} 件`,
                },
              })),
              answer: String(statusChanges().length),
            },
          ]}
          sendLabel={{ en: 'Show both records', ja: '2 つの記録を見る' }}
          onSend={() => setOutageShown(true)}
          onAgain={() => setOutageShown(false)}
          revealed={outageShown}
          sending={false}
          why={{
            en: 'A poll sees the link only at the moment it asks, and the link was up at both. ON_CHANGE sends when the state changes: once down, once up.',
            ja: '問い合わせで分かるのは、その瞬間の状態だけです。どちらの時刻にも回線は UP でした。ON_CHANGE は状態が変わったときに送るので、DOWN と UP の 2 件です。',
          }}
        />
      ) : null}

      {outageShown ? (
        <div style={CARD} data-testid="telemetry-status">
          <div style={LESSON_LABEL}>
            {t('The link went down for 30 seconds at 6:40', '6:40 から 30 秒間の回線断')}
          </div>
          <table style={{ borderCollapse: 'collapse', fontSize: 13 }}>
            <tbody>
              <tr>
                <td style={{ padding: 4, fontWeight: 700 }}>
                  {t('SNMP polls', 'SNMP の問い合わせ')}
                </td>
                <td style={{ padding: 4, fontFamily: 'monospace' }} data-testid="telemetry-polled">
                  {polledStatus()
                    .map((p) => `${clock(p.at)} ${p.status}`)
                    .join(', ')}
                </td>
              </tr>
              <tr>
                <td style={{ padding: 4, fontWeight: 700 }}>ON_CHANGE</td>
                <td style={{ padding: 4, fontFamily: 'monospace' }} data-testid="telemetry-changes">
                  {statusChanges()
                    .map((c) => `${clock(c.at)} ${c.status}`)
                    .join(', ')}
                </td>
              </tr>
            </tbody>
          </table>
          <p style={{ margin: '8px 0 0', lineHeight: 1.7 }}>
            {t(
              'Both polls found the link up: the outage fell between them (SNMP can push linkDown/linkUp traps for this one event, but not a stream of counters). ON_CHANGE reported it the second it happened, and again when it came back. That is why networks that need to react — reroute, alert, plan capacity — stream rather than poll.',
              '2 回の問い合わせはどちらも「UP」でした。障害がちょうどその間に起きたからです（この障害だけなら SNMP も linkDown/linkUp トラップで知らせられますが、カウンタを流し続けることはできません）。ON_CHANGE は、落ちた瞬間と戻った瞬間に知らせました。素早く反応したいネットワーク（経路の切り替え、警報、容量計画）が、問い合わせではなくストリーミングを使うのはこのためです。',
            )}
          </p>
        </div>
      ) : null}
    </div>
  );
}

export default function TelemetryDemo() {
  return (
    <DemoShell
      title="Streaming telemetry"
      desc="A five-minute poll and a ten-second stream of the same link: what each one sees"
    >
      <TelemetryLesson />
    </DemoShell>
  );
}
