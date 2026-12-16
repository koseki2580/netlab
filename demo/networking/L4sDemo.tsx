import { useMemo, useState } from 'react';
import {
  LESSON_CARD,
  LESSON_LABEL,
  LESSON_TEAL_BUTTON,
  LESSON_TEAL_BUTTON_DISABLED,
  lessonChoice,
  predictionMark,
} from '../components/lessonStyles';
import { LessonChallenges } from '../components/LessonChallenges';
import { RuleBreak } from '../components/RuleBreak';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import {
  BASE_RTT_MS,
  BUFFER,
  CAPACITY,
  INCREASE,
  MARK_THRESHOLD,
  SCENARIOS,
  afterFirstDrop,
  simulate,
  type L4sScenario,
} from './l4s';
import { BUFFER_RANGE, l4sChallenges } from './l4sChallenges';
import { RULE_BREAK_BUFFER, l4sRuleBreak } from './l4sRuleBreak';

const NAMES: Record<L4sScenario, readonly [string, string]> = {
  'classic-deep': ['Classic TCP, deep buffer', '従来の TCP・深いバッファ'],
  'classic-shallow': ['Classic TCP, shallow buffer', '従来の TCP・浅いバッファ'],
  l4s: ['L4S (ECN marks from 1 ms)', 'L4S（1 ms から ECN マーク）'],
};

/** The asked case (REQ-686): a classic sender overflows the 20-packet buffer and halves. */
const ASKED = afterFirstDrop('classic-shallow');
const DEEP = afterFirstDrop('classic-deep');
/** Shares of the line, %: still full; what the halved window fills; half. */
const SHARES: readonly number[] = [100, ASKED.usedPct, 50];

const cell: React.CSSProperties = {
  padding: 4,
  borderBottom: '1px solid var(--netlab-border)',
  fontSize: 13,
};

const CHART_W = 360;
const CHART_H = 120;
const CHART_MAX_MS = 20;

/**
 * The queueing delay, round by round, as a line, or (while the L4S sender ignores
 * loss) its window against what the line carries: there the delay stays capped by
 * the small buffer and would look calm, while the window runs away.
 */
function DelayChart({
  scenario,
  buffer,
  respondToLoss,
  marksEcn,
  metric,
}: {
  scenario: L4sScenario;
  buffer: number;
  respondToLoss: boolean;
  marksEcn: boolean;
  metric: 'delay' | 'window';
}) {
  const t = useT();
  const outcome = useMemo(
    () => simulate(scenario, buffer, respondToLoss, marksEcn),
    [scenario, buffer, respondToLoss, marksEcn],
  );
  const rounds = outcome.rounds;
  const lastWindow = rounds[rounds.length - 1]!.window;
  const top =
    metric === 'delay'
      ? CHART_MAX_MS
      : Math.ceil(Math.max(...rounds.map((r) => r.window)) / CAPACITY) * CAPACITY;
  const value = (round: (typeof rounds)[number]) =>
    metric === 'delay' ? round.delayMs : round.window;
  const ticks = metric === 'delay' ? [0, 10, 20] : [0, CAPACITY, top];
  const tickLabel = (tick: number) => (metric === 'delay' ? `${tick} ms` : `${tick}`);
  const yOf = (v: number) => CHART_H - (v / top) * CHART_H;
  const step = CHART_W / (rounds.length - 1);
  const points = rounds
    .map((round, index) => `${(index * step).toFixed(1)},${yOf(value(round)).toFixed(1)}`)
    .join(' ');
  return (
    <svg
      data-testid="l4s-chart"
      data-scenario={scenario}
      data-metric={metric}
      viewBox={`-44 -8 ${CHART_W + 54} ${CHART_H + 32}`}
      style={{ width: '100%', maxWidth: 480 }}
      role="img"
      aria-label={
        metric === 'delay'
          ? t(
              `Queueing delay over ${rounds.length} round trips: at most ${outcome.maxDelayMs} ms`,
              `${rounds.length} 往復の間の待ち時間：最大 ${outcome.maxDelayMs} ms`,
            )
          : t(
              `Window over ${rounds.length} round trips: it grows to ${lastWindow} packets for a line that carries ${CAPACITY}`,
              `${rounds.length} 往復の間のウィンドウ：回線が運べるのは ${CAPACITY} パケットなのに、${lastWindow} パケットまで増えます`,
            )
      }
    >
      {ticks.map((tick) => (
        <g key={tick}>
          <line
            x1={0}
            x2={CHART_W}
            y1={yOf(tick)}
            y2={yOf(tick)}
            stroke="var(--netlab-border)"
            strokeDasharray={metric === 'window' && tick === CAPACITY ? '4 3' : undefined}
          />
          <text
            x={-6}
            y={yOf(tick) + 4}
            textAnchor="end"
            fontSize={12}
            fill="var(--netlab-text-secondary)"
          >
            {tickLabel(tick)}
          </text>
        </g>
      ))}
      {metric === 'window' ? (
        <text
          x={CHART_W}
          y={yOf(CAPACITY) - 4}
          textAnchor="end"
          fontSize={12}
          fill="var(--netlab-text-secondary)"
        >
          {t('what the line carries', '回線が運べる量')}
        </text>
      ) : null}
      <polyline points={points} fill="none" stroke="var(--netlab-accent-cyan)" strokeWidth={2} />
      <text
        x={CHART_W / 2}
        y={CHART_H + 18}
        textAnchor="middle"
        fontSize={12}
        fill="var(--netlab-text-secondary)"
      >
        {metric === 'delay'
          ? t('round trips →', '往復 →')
          : t('round trips → (window, packets)', '往復 →（ウィンドウ、パケット）')}
      </text>
    </svg>
  );
}

/** The lesson, inside DemoShell so it reads the page's language (L023). */
function L4sLesson() {
  const t = useT();
  const [guess, setGuess] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [shown, setShown] = useState<L4sScenario>('classic-deep');
  const [buffer, setBuffer] = useState(BUFFER['classic-deep']);
  // REQ-451: what was shown before the L4S sender stopped responding to loss; null while it responds.
  const [beforeBreak, setBeforeBreak] = useState<{ shown: L4sScenario; buffer: number } | null>(
    null,
  );
  const ruleBroken = beforeBreak !== null;
  const onBreak = (broken: boolean) => {
    if (broken) {
      setBeforeBreak({ shown, buffer });
      setShown('l4s');
      setBuffer(RULE_BREAK_BUFFER);
    } else if (beforeBreak) {
      setShown(beforeBreak.shown);
      setBuffer(beforeBreak.buffer);
      setBeforeBreak(null);
    }
  };
  // Only the L4S sender's rule is broken; classic senders always halve on loss.
  const respondToLoss = !(ruleBroken && shown === 'l4s');
  const ignoringLoss = !respondToLoss;
  // The rule-break's path runs through an ordinary router that marks no ECN.
  const marksEcn = !ruleBroken;
  const mine = simulate(shown, buffer, respondToLoss, marksEcn);
  const outcomes = useMemo(
    () =>
      Object.fromEntries(SCENARIOS.map((id) => [id, simulate(id)])) as Record<
        L4sScenario,
        ReturnType<typeof simulate>
      >,
    [],
  );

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
      <div style={LESSON_CARD}>
        <div style={LESSON_LABEL}>L4S</div>
        <p style={{ margin: 0, lineHeight: 1.7 }}>
          {t(
            `A sender keeps adding a few packets per round trip until the bottleneck tells it to slow down. Classic TCP is told by a drop, once the buffer is full, and then halves. L4S (Low Latency, Low Loss, Scalable throughput) is told early: its packets carry ECT(1), the router marks them CE as soon as the queue passes ${MARK_THRESHOLD} packets (1 ms), and the sender backs off in proportion to the marks.`,
            `送り手は、ボトルネックから「減らして」と伝えられるまで、往復ごとに少しずつパケットを増やします。従来の TCP は、バッファがあふれてパケットが捨てられたときに初めて気づき、送る量を半分にします。L4S（低遅延・低損失・スケーラブルな帯域）は早く伝えられます。パケットに ECT(1) の印を付けておくと、ルータは待ち行列が ${MARK_THRESHOLD} パケット（1 ms）を超えた時点で CE の印に書き換え、送り手は印の数に応じて少しだけ減らします。`,
          )}
        </p>
        <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--netlab-text-secondary)' }}>
          {t(
            `Here the line sends 100 packets per ${BASE_RTT_MS} ms round trip, so 100 packets waiting add ${BASE_RTT_MS} ms of delay.`,
            `ここでは回線が ${BASE_RTT_MS} ms の 1 往復で 100 パケットを送ります。100 パケット待てば、遅延が ${BASE_RTT_MS} ms 増えます。`,
          )}
        </p>
      </div>

      <div style={LESSON_CARD} data-testid="l4s-predict">
        <div style={LESSON_LABEL}>{t('Predict first', 'まず予想')}</div>
        <p style={{ margin: '0 0 8px', lineHeight: 1.7 }}>
          {t(
            `Put classic TCP behind a buffer of only ${BUFFER['classic-shallow']} packets, to keep the delay short. Its window, the packets in flight, has grown to ${ASKED.before}: ${CAPACITY} on the line, ${BUFFER['classic-shallow']} waiting, and the rest dropped. What share of the line does it use in the next round trip?`,
            `遅延を短くするため、従来の TCP の前のバッファを ${BUFFER['classic-shallow']} パケットだけにします。ウィンドウ（送信中のパケット数）が ${ASKED.before} まで増えました。${CAPACITY} が回線に乗り、${BUFFER['classic-shallow']} が待ち、残りは捨てられます。次の 1 往復で、回線の何 % を使う？`,
          )}
        </p>
        <div
          role="radiogroup"
          aria-label={t('Your prediction', '予想')}
          style={{ display: 'grid', gap: 6 }}
        >
          {SHARES.map((id) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={guess === id}
              data-testid={`l4s-guess-${id}`}
              disabled={revealed}
              onClick={() => setGuess(id)}
              style={{ ...lessonChoice(guess === id), textAlign: 'left' }}
            >
              {predictionMark(id, guess, ASKED.usedPct, revealed)}
              {`${id} %`}
            </button>
          ))}
        </div>
        {revealed ? (
          <p
            data-testid="l4s-reveal"
            data-right={String(guess === ASKED.usedPct)}
            role="status"
            style={{ margin: '8px 0 0', lineHeight: 1.7 }}
          >
            <strong>
              {guess === ASKED.usedPct
                ? t('As you predicted. ', '予想どおりです。')
                : t('Not what you predicted. ', '予想とちがいました。')}
            </strong>
            {t(
              `${ASKED.usedPct} %: half of ${ASKED.before} is ${ASKED.after}, and the line carries ${CAPACITY} per round trip, so it stays partly empty until the window has grown back. With a buffer of ${BUFFER['classic-deep']} the window reaches ${DEEP.before}, and its half, ${DEEP.after}, still fills the line; but that much queue means up to ${BASE_RTT_MS} ms more delay. So classic TCP has to pick. L4S is told while the queue is still short and backs off a little instead of halving: below, it keeps the line nearly full and the delay short, and here loses no packet.`,
              `${ASKED.usedPct} % です。${ASKED.before} の半分は ${ASKED.after} で、回線は 1 往復で ${CAPACITY} 運べるので、ウィンドウが元に戻るまで回線の一部が空きます。バッファが ${BUFFER['classic-deep']} なら、ウィンドウは ${DEEP.before} まで増え、その半分の ${DEEP.after} でも回線は埋まります。ただし待ち行列が伸びて、遅延が最大 ${BASE_RTT_MS} ms 増えます。従来の TCP はどちらかを選ぶしかありません。L4S は待ち行列が短いうちに伝えられ、半分ではなく少しだけ減らします。下の表のとおり、回線をほぼ埋めたまま遅延も短く、ここではパケットも失いません。`,
            )}
          </p>
        ) : (
          <button
            type="button"
            data-testid="l4s-reveal-button"
            disabled={guess === null}
            style={{
              ...(guess !== null ? LESSON_TEAL_BUTTON : LESSON_TEAL_BUTTON_DISABLED),
              marginTop: 8,
            }}
            onClick={() => setRevealed(true)}
          >
            {guess !== null
              ? t('Run all three', '3 つを走らせる')
              : t('Predict first', '先に予想を選んでください')}
          </button>
        )}
      </div>

      {revealed ? (
        <div style={LESSON_CARD} data-testid="l4s-results">
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left', color: 'var(--netlab-text-secondary)' }}>
                <th style={cell} />
                <th style={cell}>{t('Line used', '回線の使用率')}</th>
                <th style={cell}>{t('Delay, average / worst', '遅延（平均／最大）')}</th>
                <th style={cell}>{t('Dropped', '捨てられた')}</th>
              </tr>
            </thead>
            <tbody>
              {SCENARIOS.map((id) => {
                const outcome = outcomes[id];
                return (
                  <tr key={id} data-testid={`l4s-row-${id}`}>
                    <td style={cell}>{t(...NAMES[id])}</td>
                    <td
                      style={{ ...cell, fontFamily: 'monospace' }}
                    >{`${outcome.utilisationPct} %`}</td>
                    <td
                      style={{ ...cell, fontFamily: 'monospace' }}
                    >{`${outcome.averageDelayMs} / ${outcome.maxDelayMs} ms`}</td>
                    <td style={{ ...cell, fontFamily: 'monospace' }}>
                      {outcome.drops.toLocaleString('en')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div role="tablist" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
            {SCENARIOS.map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={shown === id}
                data-testid={`l4s-show-${id}`}
                onClick={() => {
                  setShown(id);
                  setBuffer(BUFFER[id]);
                }}
                style={lessonChoice(shown === id)}
              >
                {t(...NAMES[id])}
              </button>
            ))}
          </div>
          <p
            data-testid="l4s-shown"
            style={{ margin: '10px 0 4px', fontSize: 13, fontWeight: 700 }}
          >
            {ignoringLoss
              ? t('Shown: L4S (ignoring loss)', '表示中：L4S（損失を無視）')
              : t(`Shown: ${NAMES[shown][0]}`, `表示中：${NAMES[shown][1]}`)}
          </p>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            {t('Its buffer', 'このバッファ')}
            <input
              type="range"
              min={BUFFER_RANGE.min}
              max={BUFFER_RANGE.max}
              step={BUFFER_RANGE.step}
              value={buffer}
              data-testid="l4s-buffer"
              onChange={(event) => setBuffer(Number(event.target.value))}
              style={{ minHeight: 44 }}
            />
            <span style={{ fontFamily: 'monospace' }}>
              {t(`${buffer} packets`, `${buffer} パケット`)}
            </span>
          </label>
          <p
            data-testid="l4s-mine"
            data-used={mine.utilisationPct}
            data-worst={mine.maxDelayMs}
            style={{ margin: '4px 0', fontSize: 13, fontFamily: 'monospace' }}
          >
            {t(
              `Line used ${mine.utilisationPct} % · delay ${mine.averageDelayMs} / ${mine.maxDelayMs} ms · dropped ${mine.drops.toLocaleString('en')}`,
              `使用率 ${mine.utilisationPct} %・遅延 ${mine.averageDelayMs} / ${mine.maxDelayMs} ms・捨てられた ${mine.drops.toLocaleString('ja')}`,
            )}
          </p>
          <DelayChart
            scenario={shown}
            buffer={buffer}
            respondToLoss={respondToLoss}
            marksEcn={marksEcn}
            metric={ignoringLoss ? 'window' : 'delay'}
          />
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--netlab-text-secondary)' }}>
            {t(
              `If a buffer is too small even for L4S’s short queue, packets are still dropped, and an L4S sender then halves like classic TCP (RFC 9331). In a real network L4S and classic traffic share the line through a dual-queue AQM (RFC 9332), which keeps classic flows from being starved. The marks reach the sender in the ACKs, counted by Accurate ECN. Simplified: whole packets, the window grows by ${INCREASE} packets a round, and a round always lasts the base round trip.`,
              `L4S の短い待ち行列すら入らないほどバッファが小さければパケットは捨てられ、そのとき L4S の送り手も従来の TCP と同じく半分に減らします（RFC 9331）。実際のネットワークでは、L4S と従来の通信はデュアルキュー AQM（RFC 9332）で回線を分け合い、従来の通信が締め出されないようにします。印は ACK に載って送り手に戻り、Accurate ECN で数えられます。簡略化：パケットは 1 個単位、ウィンドウは 1 往復に ${INCREASE} パケットずつ増え、1 往復の長さは待ち行列があっても基本の往復時間のままとしています。`,
            )}
          </p>
        </div>
      ) : null}
      {revealed ? (
        <RuleBreak
          {...l4sRuleBreak()}
          broken={ruleBroken}
          onBreak={onBreak}
          showTestId="l4s-chart"
        />
      ) : null}
      {revealed ? (
        <LessonChallenges
          lessonId="l4s"
          challenges={l4sChallenges(
            beforeBreak
              ? { scenario: beforeBreak.shown, bufferPackets: beforeBreak.buffer }
              : { scenario: shown, bufferPackets: buffer },
          )}
        />
      ) : null}
    </div>
  );
}

export default function L4sDemo() {
  return (
    <DemoShell
      title="L4S"
      desc="One bottleneck, three senders: told it is full by a drop, or early by an ECN mark."
    >
      <L4sLesson />
    </DemoShell>
  );
}
