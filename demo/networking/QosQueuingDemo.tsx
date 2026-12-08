import { useMemo, useState, type CSSProperties } from 'react';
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
  BC_BITS,
  BUFFER_BYTES,
  BURST_MBPS,
  CALLS,
  CIR_BPS,
  LINK_BPS,
  PRIORITY_BPS,
  ROGUE_MBPS,
  RUN_US,
  TICKS,
  bucketLevelPerTick,
  customerTraffic,
  offeredPerTick,
  police,
  runLink,
  sentPerTick,
  shape,
  type Scheduler,
} from './qosQueuing';
import {
  DEPTH_MAX_KBIT,
  DEPTH_MIN_KBIT,
  DEPTH_STEP_KBIT,
  qosQueuingChallenges,
} from './qosQueuingChallenges';
import { qosQueuingRuleBreak } from './qosQueuingRuleBreak';

type ConditionGuess = 'policer-drops' | 'shaper-drops' | 'both-drop' | 'neither';
const CONDITION_GUESSES: readonly ConditionGuess[] = [
  'policer-drops',
  'shaper-drops',
  'both-drop',
  'neither',
];
type DelayGuess = '1' | '20' | '120' | '1000';
const DELAY_GUESSES: readonly DelayGuess[] = ['1', '20', '120', '1000'];
const SCHEDULERS: readonly Scheduler[] = ['fifo', 'llq', 'priority-unpoliced'];

/** The option nearest a computed delay in ms. */
const delayBucket = (ms: number): DelayGuess =>
  ms < 5 ? '1' : ms < 60 ? '20' : ms < 500 ? '120' : '1000';

const ms = (us: number) => {
  const value = us / 1000;
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ms`;
};
const mbps = (value: number, digits = 1) => `${value.toFixed(digits)} Mbit/s`;

const W = 400;
const H = 130;
const PAD = 28;

interface Series {
  readonly values: readonly (number | null)[];
  readonly color: string;
  readonly dashed?: boolean;
}

/** One line per series over the two seconds, a 10 ms tick per point; gaps where a value is null. */
function TickChart({
  series,
  yMax,
  unit,
  testId,
  label,
}: {
  series: readonly Series[];
  yMax: number;
  unit: string;
  testId: string;
  label: string;
}) {
  const t = useT();
  const x = (tick: number) => PAD + (tick / (TICKS - 1)) * (W - PAD - 6);
  const y = (value: number) => H - 16 - (Math.min(value, yMax) / yMax) * (H - 36);
  const segments = (values: readonly (number | null)[]) => {
    const runs: string[] = [];
    let run: string[] = [];
    values.forEach((value, tick) => {
      if (value === null) {
        if (run.length) runs.push(run.join(' '));
        run = [];
      } else run.push(`${x(tick).toFixed(1)},${y(value).toFixed(1)}`);
    });
    if (run.length) runs.push(run.join(' '));
    return runs;
  };
  return (
    <svg
      data-testid={testId}
      viewBox={`0 0 ${W} ${H}`}
      style={{ width: '100%', maxWidth: 560 }}
      role="img"
      aria-label={label}
    >
      {[0, yMax / 2, yMax].map((tick) => (
        <g key={tick}>
          <line
            x1={PAD}
            x2={W - 6}
            y1={y(tick)}
            y2={y(tick)}
            stroke="var(--netlab-border-subtle)"
          />
          <text
            x={PAD - 4}
            y={y(tick) + 4}
            textAnchor="end"
            fontSize={10}
            fill="var(--netlab-text-secondary)"
          >
            {Math.round(tick)}
          </text>
        </g>
      ))}
      {series.map((line, index) =>
        segments(line.values).map((points, run) => (
          <polyline
            key={`${index}-${run}`}
            points={points}
            fill="none"
            stroke={line.color}
            strokeWidth={line.dashed ? 1 : 2}
            strokeDasharray={line.dashed ? '4 3' : undefined}
          />
        )),
      )}
      <text x={PAD} y={10} fontSize={10} fill="var(--netlab-text-secondary)">
        {unit}
      </text>
      <text x={W - 6} y={H - 2} textAnchor="end" fontSize={10} fill="var(--netlab-text-secondary)">
        {t(`time → ${RUN_US / 1e6} s, 10 ms steps`, `時間 → ${RUN_US / 1e6} 秒（10 ms 刻み）`)}
      </text>
    </svg>
  );
}

function Facts({ rows }: { rows: readonly (readonly [string, string, string])[] }) {
  return (
    <table style={{ borderCollapse: 'collapse', marginTop: 8, fontSize: 13 }}>
      <tbody>
        {rows.map(([label, value, id]) => (
          <tr key={id}>
            <td style={{ padding: 4 }}>{label}</td>
            <td
              style={{ padding: 4, fontFamily: 'monospace', fontWeight: 700 }}
              data-testid={`qq-${id}`}
            >
              {value}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Reveal({ right, testId, children }: { right: boolean; testId: string; children: string }) {
  const t = useT();
  return (
    <p
      data-testid={testId}
      data-right={String(right)}
      role="status"
      style={{ margin: '8px 0 0', lineHeight: 1.7 }}
    >
      <strong>
        {right
          ? t('As you predicted. ', '予想どおりです。')
          : t('Not what you predicted. ', '予想とちがいました。')}
      </strong>
      {children}
    </p>
  );
}

/** Marks the link's view while the rule is off (REQ-451). */
const RULE_OFF_BADGE: CSSProperties = {
  display: 'inline-block',
  padding: '2px 8px',
  borderRadius: 999,
  border: '1px solid var(--netlab-accent-orange)',
  color: 'var(--netlab-accent-orange)',
  fontSize: 12,
  fontWeight: 700,
};

/** The lesson, inside DemoShell so it reads the page's language (L023). */
function QosQueuingLesson() {
  const t = useT();
  const traffic = useMemo(() => customerTraffic(), []);
  const policed = useMemo(() => police(traffic), [traffic]);
  const shaped = useMemo(() => shape(traffic), [traffic]);
  const offered = useMemo(() => offeredPerTick(traffic), [traffic]);
  const [conditionGuess, setConditionGuess] = useState<ConditionGuess | null>(null);
  const [conditionShown, setConditionShown] = useState(false);
  const [view, setView] = useState<'police' | 'shape'>('police');
  const [depthKbit, setDepthKbit] = useState(DEPTH_MIN_KBIT);
  // The reveal speaks of the asked 100 kbit bucket; the slider changes only what is shown after it.
  const policedAt = useMemo(() => police(traffic, CIR_BPS, depthKbit * 1000), [traffic, depthKbit]);
  const shapedAt = useMemo(() => shape(traffic, CIR_BPS, depthKbit * 1000), [traffic, depthKbit]);

  // REQ-534: the bucket behind the chart, for the view shown.
  const viewed = view === 'police' ? policedAt : shapedAt;
  const viewedColor =
    view === 'police' ? 'var(--netlab-accent-orange)' : 'var(--netlab-accent-cyan)';
  const bucketLevels = useMemo(() => bucketLevelPerTick(viewed), [viewed]);
  const firstTickMbps = sentPerTick(viewed)[0] ?? 0;
  // Dry: some packet found too few tokens (the policer dropped it, the shaper held it).
  const runsDry = view === 'police' ? viewed.droppedPackets > 0 : viewed.maxDelayUs > 0;

  const [delayGuess, setDelayGuess] = useState<DelayGuess | null>(null);
  const [delayShown, setDelayShown] = useState(false);
  const [scheduler, setScheduler] = useState<Scheduler>('fifo');
  const [rogueEf, setRogueEf] = useState(false);
  // REQ-451: LLQ's priority policer turned off. While the rule is off the link
  // runs its scene, LLQ with the backup marked EF and no policer; the scheduler
  // buttons and the EF checkbox are locked, and restoring the rule brings back
  // the learner's own scheduler and marking (they are never changed).
  const [broken, setBroken] = useState(false);
  const ruleBreak = useMemo(() => qosQueuingRuleBreak(), []);
  const shownScheduler: Scheduler = broken ? 'llq' : scheduler;
  const shownRogue = broken || rogueEf;
  const running: Scheduler = broken ? 'priority-unpoliced' : scheduler;
  const fifo = useMemo(() => runLink({ scheduler: 'fifo', rogueEf: false }), []);
  const link = useMemo(
    () => runLink({ scheduler: running, rogueEf: shownRogue }),
    [running, shownRogue],
  );
  const delayTruth = delayBucket(fifo.voice.maxDelayUs / 1000);
  // The challenges check the learner's settings; the broken scene reaches none.
  const challenges = useMemo(
    () => qosQueuingChallenges({ depthKbit, scheduler, rogueEf }),
    [depthKbit, scheduler, rogueEf],
  );

  const conditionTruth: ConditionGuess =
    policed.droppedPackets > 0 && shaped.droppedPackets === 0 ? 'policer-drops' : 'both-drop';
  const conditionLabel = (guess: ConditionGuess) =>
    ({
      'policer-drops': t(
        'The policer drops, the shaper delays',
        'ポリサーが捨て、シェーパーが遅らせる',
      ),
      'shaper-drops': t(
        'The shaper drops, the policer delays',
        'シェーパーが捨て、ポリサーが遅らせる',
      ),
      'both-drop': t('Both drop the same packets', 'どちらも同じパケットを捨てる'),
      neither: t('Neither — 5 Mbit/s is the average', 'どちらも何もしない（平均は 5 Mbit/s 以下）'),
    })[guess];
  const schedulerLabel = (id: Scheduler) =>
    ({
      fifo: t('One FIFO queue', 'FIFO キュー 1 本'),
      llq: t('LLQ: policed priority + class queue', 'LLQ：ポリシング付き優先 + クラスキュー'),
      'priority-unpoliced': t('Priority without a policer', 'ポリサーなしの優先'),
    })[id];
  const runMbps = (bytes: number) => (bytes * 8) / RUN_US;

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
        <div style={LESSON_LABEL}>{t('QoS queuing', 'QoS のキューイング')}</div>
        <p style={{ margin: 0, lineHeight: 1.7 }}>
          {t(
            'Marking (DSCP) only labels packets. What happens to them is decided where a link is full: a token bucket decides how much may pass, and a scheduler decides which waiting packet goes next. Here the packets are already marked — voice as EF, the rest as best effort.',
            'マーキング（DSCP）はパケットに印を付けるだけです。実際の扱いはリンクがあふれる場所で決まります。トークンバケットがどれだけ通すかを決め、スケジューラが待っているパケットのどれを次に送るかを決めます。ここではパケットはもう印付きです（音声は EF、残りはベストエフォート）。',
          )}
        </p>
        <p style={{ margin: '8px 0 0', lineHeight: 1.7 }} data-testid="qq-terms">
          {t(
            'Token bucket: tokens drip into a bucket at a steady rate (the contracted rate), and a packet passes by spending as many tokens as its size. The bucket’s depth (Bc) is the largest burst that can pass at once.',
            'トークンバケット：バケツに一定の速さ（契約帯域）でトークンが貯まり、パケットは自分の大きさ分のトークンを使って通ります。バケツの深さ（Bc）が、一度に通せるバーストの大きさです。',
          )}
        </p>
        <ul style={{ margin: '8px 0 0', paddingLeft: 20, lineHeight: 1.7 }}>
          <li>
            {t(
              'DSCP: a 6-bit field in the IP header that labels the packet’s class.',
              'DSCP：IP ヘッダーの中の 6 ビットの欄で、パケットのクラスを表す印です。',
            )}
          </li>
          <li>
            {t(
              'EF (Expedited Forwarding): the DSCP value for traffic that must not wait, such as voice.',
              'EF（Expedited Forwarding）：音声のように待たせてはいけない通信に付ける DSCP の値です。',
            )}
          </li>
          <li>
            {t(
              'FIFO: one queue, first in first out — packets leave in the order they arrived.',
              'FIFO：キューが 1 本で、着いた順にそのまま送り出す方式です。',
            )}
          </li>
          <li>
            {t(
              'LLQ (low-latency queuing): EF gets a queue that is always served first, held to a set rate so it cannot take the whole link.',
              'LLQ（低遅延キューイング）：EF 専用のキューをいつも先に送り、決めた帯域までに制限してリンクを使い切らせない方式です。',
            )}
          </li>
        </ul>
      </div>

      <div style={LESSON_CARD} data-testid="qq-condition">
        <div style={LESSON_LABEL}>
          {t('1 · Policing or shaping a contract', '1 · 契約帯域のポリシングとシェーピング')}
        </div>
        <p style={{ margin: '0 0 8px', lineHeight: 1.7 }}>
          {t(
            `A customer pays for ${CIR_BPS / 1e6} Mbit/s. Their traffic comes in bursts: 100 ms at 15 Mbit/s every 400 ms (3.75 Mbit/s on average). The provider enforces the contract with a token bucket of ${BC_BITS / 1000} kbit refilled at ${CIR_BPS / 1e6} Mbit/s — either a policer or a shaper. Which drops packets, and which only delays them?`,
            `ある顧客の契約は ${CIR_BPS / 1e6} Mbit/s です。通信はバースト状で、400 ms ごとに 15 Mbit/s で 100 ms 送ります（平均 3.75 Mbit/s）。事業者は ${CIR_BPS / 1e6} Mbit/s で補充される ${BC_BITS / 1000} kbit のトークンバケットで契約を守らせます。使うのはポリサーかシェーパーです。パケットを捨てるのはどちらで、遅らせるだけなのはどちら？`,
          )}
        </p>
        <div
          role="radiogroup"
          aria-label={t('Your prediction', '予想')}
          style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
        >
          {CONDITION_GUESSES.map((guess) => (
            <button
              key={guess}
              type="button"
              role="radio"
              aria-checked={conditionGuess === guess}
              data-testid={`qq-guess-${guess}`}
              disabled={conditionShown}
              onClick={() => setConditionGuess(guess)}
              style={lessonChoice(conditionGuess === guess)}
            >
              {predictionMark(guess, conditionGuess, conditionTruth, conditionShown)}
              {conditionLabel(guess)}
            </button>
          ))}
        </div>
        {conditionShown ? (
          <>
            <Reveal right={conditionGuess === conditionTruth} testId="qq-condition-reveal">
              {t(
                `A policer drops a packet that finds too few tokens; a shaper holds it in a queue until enough have dripped in. The policer drops ${policed.droppedPackets} of ${policed.offeredPackets} packets and delays none; the shaper drops none and holds packets up to ${ms(shaped.maxDelayUs)}. Both send no faster than ${CIR_BPS / 1e6} Mbit/s after the bucket's first ${BC_BITS / 1000} kbit. A shaper needs a queue to do it; a policer has none. A TCP sender behind the policer would see the losses and slow down — here the load stays as offered.`,
                `トークンが足りないパケットを、ポリサーは捨て、シェーパーはトークンが貯まるまでキューで待たせます。ポリサーは ${policed.offeredPackets} 個中 ${policed.droppedPackets} 個を捨て、遅らせるパケットはありません。シェーパーは 1 個も捨てず、最大 ${ms(shaped.maxDelayUs)} 待たせます。どちらもバケットの最初の ${BC_BITS / 1000} kbit を過ぎると ${CIR_BPS / 1e6} Mbit/s より速くは送りません。シェーパーにはそのためのキューが要り、ポリサーにはキューがありません。ポリサーの手前の TCP は損失を見て送信を緩めますが、ここでは送る量を変えていません。`,
              )}
            </Reveal>
            <div
              role="group"
              aria-label={t('Show', '表示')}
              style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}
            >
              {(['police', 'shape'] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={view === id}
                  data-testid={`qq-view-${id}`}
                  onClick={() => setView(id)}
                  style={lessonChoice(view === id)}
                >
                  {id === 'police'
                    ? t('Policer output', 'ポリサーの出力')
                    : t('Shaper output', 'シェーパーの出力')}
                </button>
              ))}
            </div>
            <label
              style={{
                display: 'flex',
                gap: 6,
                alignItems: 'center',
                marginTop: 8,
                flexWrap: 'wrap',
              }}
            >
              {t('Bucket depth (Bc)', 'バケットの深さ（Bc）')}
              <input
                type="range"
                min={DEPTH_MIN_KBIT}
                max={DEPTH_MAX_KBIT}
                step={DEPTH_STEP_KBIT}
                value={depthKbit}
                data-testid="qq-depth"
                onChange={(event) => setDepthKbit(Number(event.target.value))}
                style={{ minHeight: 44 }}
              />
              <span style={{ fontFamily: 'monospace' }} data-testid="qq-depth-value">
                {`${depthKbit} kbit`}
              </span>
              <span style={{ fontFamily: 'monospace' }} data-testid="qq-depth-readout">
                {t(
                  `→ policer drops ${policedAt.droppedPackets} · shaper longest hold ${ms(shapedAt.maxDelayUs)}`,
                  `→ ポリサーが捨てた ${policedAt.droppedPackets} 個・シェーパーの最大の待ち ${ms(shapedAt.maxDelayUs)}`,
                )}
              </span>
            </label>
            <TickChart
              testId="qq-condition-chart"
              unit="Mbit/s"
              yMax={16}
              label={t(
                `Offered traffic (dashed) and the ${view === 'police' ? 'policer' : 'shaper'} output per 10 ms`,
                `送られた量（破線）と${view === 'police' ? 'ポリサー' : 'シェーパー'}の出力（10 ms ごと）`,
              )}
              series={[
                { values: offered, color: 'var(--netlab-text-secondary)', dashed: true },
                {
                  values: sentPerTick(viewed),
                  color: viewedColor,
                },
              ]}
            />
            <div
              data-testid="qq-condition-legend"
              style={{
                display: 'flex',
                gap: 14,
                flexWrap: 'wrap',
                fontSize: 12,
                margin: '4px 0 8px',
              }}
            >
              {[
                {
                  label: t('Offered (dashed)', '送られた量（破線）'),
                  color: 'var(--netlab-text-secondary)',
                  dashed: true,
                },
                {
                  label:
                    view === 'police'
                      ? t('Policer output', 'ポリサーの出力')
                      : t('Shaper output', 'シェーパーの出力'),
                  color: viewedColor,
                  dashed: false,
                },
                {
                  label: t('Tokens in the bucket (chart below)', 'バケツのトークン（下のグラフ）'),
                  color: 'var(--netlab-accent-green)',
                  dashed: false,
                },
              ].map((item) => (
                <span
                  key={item.label}
                  style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}
                >
                  <svg width={22} height={8} aria-hidden="true">
                    <line
                      x1={0}
                      x2={22}
                      y1={4}
                      y2={4}
                      stroke={item.color}
                      strokeWidth={item.dashed ? 1 : 2}
                      strokeDasharray={item.dashed ? '4 3' : undefined}
                    />
                  </svg>
                  {item.label}
                </span>
              ))}
            </div>
            <TickChart
              testId="qq-bucket-chart"
              unit="kbit"
              yMax={depthKbit}
              label={t(
                `Tokens in the ${view === 'police' ? 'policer' : 'shaper'}'s bucket at the start of each 10 ms`,
                `${view === 'police' ? 'ポリサー' : 'シェーパー'}のバケツにあるトークン（10 ms ごとの始め）`,
              )}
              series={[{ values: bucketLevels, color: 'var(--netlab-accent-green)' }]}
            />
            <p
              data-testid="qq-bucket-note"
              style={{ margin: '4px 0 0', fontSize: 12, lineHeight: 1.7 }}
            >
              {runsDry
                ? t(
                    `The bucket starts full at ${depthKbit} kbit, so the first 10 ms of a burst pass at ${firstTickMbps.toFixed(1)} Mbit/s, nearly the offered ${BURST_MBPS}. Once it runs dry, only ${CIR_BPS / 1e6} Mbit/s of tokens drip in, and that is all that gets through until the burst ends and the bucket refills.`,
                    `バケツは ${depthKbit} kbit の満タンで始まるので、バーストの最初の 10 ms は ${firstTickMbps.toFixed(1)} Mbit/s と、送られた ${BURST_MBPS} Mbit/s 近くで通ります。空になると、貯まるトークンは ${CIR_BPS / 1e6} Mbit/s 分だけで、バーストが終わってバケツが満ちるまで、通るのはそれだけです。`,
                  )
                : t(
                    `The bucket starts full at ${depthKbit} kbit and never runs dry here, so every burst passes as it was sent.`,
                    `バケツは ${depthKbit} kbit の満タンで始まり、ここでは空にならないので、どのバーストも送られたとおりに通ります。`,
                  )}
            </p>
            <Facts
              rows={[
                [
                  t('Policer: delivered', 'ポリサー：届いた'),
                  `${policedAt.deliveredPackets} / ${policedAt.offeredPackets}`,
                  'police-delivered',
                ],
                [
                  t('Policer: dropped', 'ポリサー：捨てた'),
                  String(policedAt.droppedPackets),
                  'police-dropped',
                ],
                [
                  t('Policer: longest hold', 'ポリサー：最大の待ち'),
                  ms(policedAt.maxDelayUs),
                  'police-delay',
                ],
                [
                  t('Policer: average rate', 'ポリサー：平均レート'),
                  mbps(runMbps(policedAt.deliveredBytes), 2),
                  'police-rate',
                ],
                [
                  t('Shaper: delivered', 'シェーパー：届いた'),
                  `${shapedAt.deliveredPackets} / ${shapedAt.offeredPackets}`,
                  'shape-delivered',
                ],
                [
                  t('Shaper: dropped', 'シェーパー：捨てた'),
                  String(shapedAt.droppedPackets),
                  'shape-dropped',
                ],
                [
                  t('Shaper: longest hold', 'シェーパー：最大の待ち'),
                  ms(shapedAt.maxDelayUs),
                  'shape-delay',
                ],
                [
                  t('Shaper: most queued', 'シェーパー：最大のキュー'),
                  `${shapedAt.maxQueueBytes / 1000} KB`,
                  'shape-queue',
                ],
                [
                  t('Shaper: average rate', 'シェーパー：平均レート'),
                  mbps(runMbps(shapedAt.deliveredBytes), 2),
                  'shape-rate',
                ],
              ]}
            />
          </>
        ) : (
          <button
            type="button"
            data-testid="qq-condition-button"
            disabled={!conditionGuess}
            style={{
              ...(conditionGuess ? LESSON_TEAL_BUTTON : LESSON_TEAL_BUTTON_DISABLED),
              marginTop: 8,
            }}
            onClick={() => setConditionShown(true)}
          >
            {conditionGuess
              ? t('Run both', '両方を動かす')
              : t('Predict first', '先に予想を選んでください')}
          </button>
        )}
      </div>

      <div style={LESSON_CARD} data-testid="qq-schedule">
        <div style={LESSON_LABEL}>
          {t('2 · Scheduling a congested link', '2 · 混雑したリンクのスケジューリング')}
        </div>
        <p style={{ margin: '0 0 8px', lineHeight: 1.7 }}>
          {t(
            `A ${LINK_BPS / 1e6} Mbit/s WAN link carries ${CALLS} phone calls (200-byte packets every 20 ms, about 1 Mbit/s). From 0.5 s to 1.5 s a bulk transfer offers 15 Mbit/s. The interface has one first-in first-out queue of ${BUFFER_BYTES / 1000} KB. How long does a voice packet wait at worst?`,
            `${LINK_BPS / 1e6} Mbit/s の WAN リンクに通話が ${CALLS} 本（20 ms ごとに 200 バイト、合計約 1 Mbit/s）流れています。0.5 秒から 1.5 秒まで、大きな転送が 15 Mbit/s 送ってきます。インターフェースのキューは ${BUFFER_BYTES / 1000} KB の FIFO 1 本です。音声パケットは最悪どれだけ待つ？`,
          )}
        </p>
        <div
          role="radiogroup"
          aria-label={t('Your prediction', '予想')}
          style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
        >
          {DELAY_GUESSES.map((guess) => (
            <button
              key={guess}
              type="button"
              role="radio"
              aria-checked={delayGuess === guess}
              data-testid={`qq-delay-${guess}`}
              disabled={delayShown}
              onClick={() => setDelayGuess(guess)}
              style={lessonChoice(delayGuess === guess)}
            >
              {predictionMark(guess, delayGuess, delayTruth, delayShown)}
              {guess === '1'
                ? t('Under 2 ms', '2 ms 未満')
                : guess === '1000'
                  ? t('Over 1 s', '1 秒以上')
                  : t(`About ${guess} ms`, `約 ${guess} ms`)}
            </button>
          ))}
        </div>
        {delayShown ? (
          <>
            <Reveal right={delayGuess === delayTruth} testId="qq-delay-reveal">
              {t(
                `${ms(fifo.voice.maxDelayUs)}. Once the transfer fills the buffer, every packet — voice too — waits behind ${BUFFER_BYTES / 1000} KB, which takes 120 ms to send at ${LINK_BPS / 1e6} Mbit/s, and voice packets that find it full are dropped (${fifo.voice.lossPct} %). ITU-T G.114 advises keeping the whole one-way trip under 150 ms; this one hop takes most of it. Now give voice its own queue.`,
                `${ms(fifo.voice.maxDelayUs)} です。転送がバッファを満たすと、音声も含めどのパケットも ${BUFFER_BYTES / 1000} KB の後ろに並びます。${LINK_BPS / 1e6} Mbit/s で送り切るのに 120 ms かかり、満杯のときに着いた音声は捨てられます（${fifo.voice.lossPct} %）。ITU-T G.114 は片道全体を 150 ms 未満に抑えるよう勧めていますが、この 1 ホップだけでその大半を使います。次は音声に専用のキューを与えてみましょう。`,
              )}
            </Reveal>
            <RuleBreak
              id={ruleBreak.id}
              rule={ruleBreak.rule}
              question={ruleBreak.question}
              options={ruleBreak.options}
              answer={ruleBreak.answer}
              broken={broken}
              onBreak={setBroken}
              withRule={ruleBreak.withRule}
              withoutRule={ruleBreak.withoutRule}
              protects={ruleBreak.protects}
              showTestId="qq-link-view"
            />
            <div
              role="group"
              aria-label={t('Scheduler', 'スケジューラ')}
              style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}
            >
              {SCHEDULERS.map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={shownScheduler === id}
                  disabled={broken}
                  data-testid={`qq-sched-${id}`}
                  onClick={() => setScheduler(id)}
                  style={lessonChoice(shownScheduler === id)}
                >
                  {schedulerLabel(id)}
                </button>
              ))}
            </div>
            <label
              style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 8, minHeight: 44 }}
            >
              <input
                type="checkbox"
                data-testid="qq-rogue"
                checked={shownRogue}
                disabled={broken}
                onChange={(event) => setRogueEf(event.target.checked)}
              />
              {t(
                `A backup job is wrongly marked EF too (+${ROGUE_MBPS} Mbit/s)`,
                `バックアップ処理まで誤って EF に（+${ROGUE_MBPS} Mbit/s）`,
              )}
            </label>
            <div data-testid="qq-link-view">
              {broken ? (
                <p data-testid="qq-rule-off" style={{ margin: '8px 0 0', lineHeight: 1.7 }}>
                  <span style={RULE_OFF_BADGE}>{t('Rule off', '規則なし')}</span>{' '}
                  {t(
                    `LLQ with its priority policer removed, and the backup marked EF: EF may now take more than ${PRIORITY_BPS / 1e6} Mbit/s. The scheduler and the marking are locked until the rule is restored, which brings back your own settings.`,
                    `LLQ から優先クラスのポリサーを外し、バックアップも EF にした状態です。EF は ${PRIORITY_BPS / 1e6} Mbit/s を超えて使えます。規則を元に戻すまでスケジューラとマーキングは固定され、戻すとあなたの設定に戻ります。`,
                  )}
                </p>
              ) : null}
              <TickChart
                testId="qq-delay-chart"
                unit={t('voice delay, ms', '音声の遅延（ms）')}
                yMax={130}
                label={t(
                  'Worst voice delay per 10 ms: FIFO (dashed) and the chosen scheduler',
                  '10 ms ごとの音声の最大遅延：FIFO（破線）と選んだスケジューラ',
                )}
                series={[
                  {
                    values: fifo.voiceDelayPerTick,
                    color: 'var(--netlab-text-secondary)',
                    dashed: true,
                  },
                  { values: link.voiceDelayPerTick, color: 'var(--netlab-accent-cyan)' },
                ]}
              />
              <Facts
                rows={[
                  [
                    t('Voice: worst delay', '音声：最大遅延'),
                    ms(link.voice.maxDelayUs),
                    'voice-delay',
                  ],
                  [
                    t('Voice: jitter (worst − best)', '音声：ジッタ（最大 − 最小）'),
                    ms(link.voice.jitterUs),
                    'voice-jitter',
                  ],
                  [t('Voice: lost', '音声：損失'), `${link.voice.lossPct} %`, 'voice-loss'],
                  [
                    t('Bulk during the transfer', '転送中のバルク'),
                    mbps(link.bulk.mbpsDuringTransfer),
                    'bulk-rate',
                  ],
                  ...(shownRogue
                    ? ([
                        [
                          t('Backup marked EF', 'EF 印のバックアップ'),
                          mbps(link.rogue.mbpsDuringTransfer),
                          'rogue-rate',
                        ],
                      ] as const)
                    : []),
                ]}
              />
            </div>
            <p style={{ margin: '8px 0 0', lineHeight: 1.7 }} data-testid="qq-schedule-note">
              {running === 'fifo'
                ? t(
                    'One queue: voice shares the bulk transfer’s wait and its drops.',
                    'キューが 1 本なので、音声もバルク転送と同じだけ待ち、同じように捨てられます。',
                  )
                : running === 'llq'
                  ? t(
                      `Low-latency queuing: EF goes first, so while only voice is EF a voice packet waits at most for the 1500-byte packet already on the wire (1.2 ms) plus its own 0.16 ms. The priority class is policed to ${PRIORITY_BPS / 1e6} Mbit/s, so it can never take more; everything else waits in its own class queue (CBWFQ would share the rest among several classes by weight). With the backup marked EF, the policer holds EF to ${PRIORITY_BPS / 1e6} Mbit/s and bulk keeps the rest — but it cannot tell calls from the backup, so calls lose packets too. Fix the marking.`,
                      `低遅延キューイング（LLQ）：EF が先に送られるので、EF が音声だけなら音声が待つのは送信中の 1500 バイト（1.2 ms）と自分の 0.16 ms だけです。優先クラスは ${PRIORITY_BPS / 1e6} Mbit/s にポリシングされ、それ以上は使えません。残りは自分のクラスキューで待ちます（CBWFQ なら複数のクラスで重みに応じて残りを分けます）。バックアップまで EF だと、ポリサーが EF を ${PRIORITY_BPS / 1e6} Mbit/s に抑えるのでバルクは残りを使えますが、通話とバックアップを区別できないため通話も損失します。直すべきはマーキングです。`,
                    )
                  : t(
                      'Strict priority with no policer: fine while EF is only voice. Mark the backup EF and it takes what it wants first — bulk is left about 1 Mbit/s and waits over a second. This is why the priority queue has its own policer.',
                      'ポリサーなしの完全優先：EF が音声だけなら問題ありません。バックアップを EF にすると先に好きなだけ使われ、バルクには約 1 Mbit/s しか残らず、1 秒以上待たされます。優先キューに専用のポリサーが付くのはこのためです。',
                    )}
            </p>
          </>
        ) : (
          <button
            type="button"
            data-testid="qq-delay-button"
            disabled={!delayGuess}
            style={{
              ...(delayGuess ? LESSON_TEAL_BUTTON : LESSON_TEAL_BUTTON_DISABLED),
              marginTop: 8,
            }}
            onClick={() => setDelayShown(true)}
          >
            {delayGuess
              ? t('Run the link', 'リンクを動かす')
              : t('Predict first', '先に予想を選んでください')}
          </button>
        )}
      </div>

      {conditionShown ? <LessonChallenges lessonId="qos-queuing" challenges={challenges} /> : null}
    </div>
  );
}

export default function QosQueuingDemo() {
  return (
    <DemoShell
      title="QoS queuing"
      desc="Police or shape a contract with a token bucket, then give voice a policed priority queue on a congested link."
    >
      <QosQueuingLesson />
    </DemoShell>
  );
}
