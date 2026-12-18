import { useEffect, useState } from 'react';
import {
  LESSON_BUTTON,
  LESSON_BUTTON_PLAIN,
  LESSON_CARD,
  LESSON_LABEL,
  lessonChoice,
} from '../components/lessonStyles';
import { LessonChallenges } from '../components/LessonChallenges';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { showDiagram, useFlight } from './lessonFlight';
import { PredictAndSend } from './PredictAndSend';
import {
  ECMP_HASHES,
  HASH_VALUES,
  HOST_GBPS,
  HOST_PORTS,
  UPLINK_GBPS,
  capacityLeftPct,
  leafToLeafHops,
  leafToLeafPaths,
  links,
  oversubscription,
  rehash,
  uplinkGbps,
  type EcmpHash,
  type Fabric,
  type FlowMove,
} from './spineLeaf';
import { spineLeafChallenges } from './spineLeafChallenges';

/** REQ-725 — the question's fabric: flows from L1 to L5 over four spines. */
const PREDICT_FABRIC: Fabric = { leaves: 8, spines: 4, failed: 1 };
const FROM_LEAF = 0;
const TO_LEAF = 4;
/** How many flows could move: the options of the question. */
const MOVED_OPTIONS = [3, 4, 6, 9, 12] as const;

const W = 400;
const H = 150;

/** A failed spine's button: greyed, struck through and dashed, unlike the cyan running one. */
const SPINE_DOWN_BUTTON = {
  ...LESSON_BUTTON_PLAIN,
  background: 'var(--netlab-bg-surface)',
  color: 'var(--netlab-text-primary)',
  textDecoration: 'line-through',
  borderStyle: 'dashed',
} as const;

/** The fabric: spines on top, leaves below, a link from every leaf to every spine. */
function FabricDrawing({
  fabric,
  down,
  onToggle,
  flows,
  progress = 0,
  moving = false,
  testId = 'sl-drawing',
}: {
  fabric: Fabric;
  down: ReadonlySet<number>;
  onToggle?: (spine: number) => void;
  /** Flows from L1 to L5 to draw on their way, each to its spine (REQ-725). */
  flows?: readonly FlowMove[];
  progress?: number;
  moving?: boolean;
  testId?: string;
}) {
  const t = useT();
  const x = (index: number, count: number) => ((index + 0.5) * W) / count;
  return (
    <svg
      data-testid={testId}
      viewBox={`0 0 ${W} ${H}`}
      style={{ width: '100%', maxWidth: 520 }}
      role="img"
      aria-label={t(
        `${fabric.leaves} leaves, each linked to all ${fabric.spines} spines; ${down.size} spine(s) down`,
        `リーフ ${fabric.leaves} 台がスパイン ${fabric.spines} 台すべてとつながる。故障中のスパイン ${down.size} 台`,
      )}
    >
      {Array.from({ length: fabric.leaves }, (_, leaf) =>
        Array.from({ length: fabric.spines }, (_, spine) => (
          <line
            key={`${leaf}-${spine}`}
            x1={x(leaf, fabric.leaves)}
            y1={H - 24}
            x2={x(spine, fabric.spines)}
            y2={24}
            stroke={down.has(spine) ? 'var(--netlab-border-strong)' : 'var(--netlab-accent-cyan)'}
            strokeDasharray={down.has(spine) ? '3 3' : undefined}
            strokeWidth={1}
          />
        )),
      )}
      {Array.from({ length: fabric.spines }, (_, spine) => (
        <g key={spine}>
          <rect
            x={x(spine, fabric.spines) - 22}
            y={10}
            width={44}
            height={24}
            rx={4}
            fill={down.has(spine) ? 'var(--netlab-bg-surface)' : 'var(--netlab-bg-primary)'}
            stroke="var(--netlab-text-secondary)"
          />
          <text
            x={x(spine, fabric.spines)}
            y={26}
            textAnchor="middle"
            fontSize={12}
            fill="var(--netlab-text-primary)"
            style={{ textDecoration: down.has(spine) ? 'line-through' : undefined }}
          >
            {`S${spine + 1}`}
          </text>
        </g>
      ))}
      {Array.from({ length: fabric.leaves }, (_, leaf) => (
        <g key={leaf}>
          <rect
            x={x(leaf, fabric.leaves) - 16}
            y={H - 34}
            width={32}
            height={22}
            rx={4}
            fill="var(--netlab-bg-primary)"
            stroke="var(--netlab-text-secondary)"
          />
          <text
            x={x(leaf, fabric.leaves)}
            y={H - 19}
            textAnchor="middle"
            fontSize={12}
            fill="var(--netlab-text-primary)"
          >
            {`L${leaf + 1}`}
          </text>
        </g>
      ))}
      {flows && progress > 0 ? (
        <g data-testid={`${testId}-packet`} data-moving={String(moving)}>
          {flows.map((flow, index) => {
            // Each flow leaves a little after the one before: up to its spine, then down.
            const p = Math.min(1, Math.max(0, (progress - index * 0.04) / 0.52));
            if (p <= 0) return null;
            const spineX = x(flow.after, fabric.spines);
            const fromX = x(FROM_LEAF, fabric.leaves);
            const toX = x(TO_LEAF, fabric.leaves);
            const up = p < 0.5;
            const k = up ? p / 0.5 : (p - 0.5) / 0.5;
            const cx = up ? fromX + (spineX - fromX) * k : spineX + (toX - spineX) * k;
            const cy = up ? H - 24 - (H - 48) * k : 24 + (H - 48) * k;
            return (
              <circle
                key={flow.hash}
                cx={cx}
                cy={cy}
                r={4}
                fill={
                  flow.moved && !moving
                    ? 'var(--netlab-accent-orange)'
                    : 'var(--netlab-accent-cyan)'
                }
                stroke="var(--netlab-bg-primary)"
              />
            );
          })}
        </g>
      ) : null}
      {/* The spines can be clicked to fail them; the buttons below do the same for keyboards. */}
      {onToggle &&
        Array.from({ length: fabric.spines }, (_, spine) => (
          <rect
            key={`hit-${spine}`}
            x={x(spine, fabric.spines) - 22}
            y={10}
            width={44}
            height={24}
            fill="transparent"
            style={{ cursor: 'pointer' }}
            onClick={() => onToggle(spine)}
          />
        ))}
    </svg>
  );
}

/** The lesson, inside DemoShell so it reads the page's language (L023). */
function SpineLeafLesson() {
  const t = useT();
  const [failedSpine, setFailedSpine] = useState(1);
  const [method, setMethod] = useState<EcmpHash>('modulo');
  const [run, setRun] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const flight = useFlight(run, 2000);
  const sent = run !== null && !flight.moving;
  useEffect(() => {
    if (sent) setRevealed(true);
  }, [sent]);
  const flows = rehash(PREDICT_FABRIC.spines, failedSpine, method);
  const movedCount = flows.filter((flow) => flow.moved).length;
  const onFailed = flows.filter((flow) => flow.before === failedSpine).length;
  const [leaves, setLeaves] = useState(8);
  const [spines, setSpines] = useState(4);
  const [down, setDown] = useState<ReadonlySet<number>>(new Set());
  const fabric: Fabric = { leaves, spines, failed: down.size };
  const toggle = (spine: number) =>
    setDown((previous) => {
      const next = new Set(previous);
      if (next.has(spine)) next.delete(spine);
      else next.add(spine);
      return next;
    });
  const ratio = oversubscription(fabric);
  const hops = leafToLeafHops(fabric);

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
        <div style={LESSON_LABEL}>{t('Spine-leaf fabrics', 'スパイン・リーフ構成')}</div>
        <p style={{ margin: 0, lineHeight: 1.7 }}>
          {t(
            'Servers plug into leaf switches. Every leaf has one link to every spine, and the spines link to nothing but leaves. Each link is a routed link, so ECMP spreads traffic over all of them and spanning tree blocks none. Data centres built this way because most of their traffic goes server to server, east–west.',
            'サーバはリーフスイッチにつながります。どのリーフもすべてのスパインと 1 本ずつつながり、スパインはリーフ以外とはつながりません。どのリンクもルーティングされるので、ECMP が通信を全部のリンクに分け、スパニングツリーが止めるリンクはありません。データセンターの通信の多くはサーバどうし（東西方向）なので、この形が広まりました。',
          )}
        </p>
      </div>

      <div style={LESSON_CARD} data-testid="sl-question">
        <div style={LESSON_LABEL}>
          {t('One flow, one spine', '1 つのフローは 1 台のスパインへ')}
        </div>
        <p style={{ margin: '0 0 8px', lineHeight: 1.7 }}>
          {t(
            `L1 sends ${HASH_VALUES} flows to L5. For each flow the leaf hashes the addresses and ports to a number from 0 to ${HASH_VALUES - 1} and maps it to one spine, so the packets of one flow always take the same path and arrive in order. With 4 spines up the flows are spread 3 per spine. Then one spine fails and the leaf maps every flow again over the 3 that are left.`,
            `L1 から L5 へ ${HASH_VALUES} 本のフローが流れます。リーフはフローごとにアドレスとポートをハッシュして 0〜${HASH_VALUES - 1} の数にし、それを 1 台のスパインに対応させます。だから 1 つのフローのパケットはいつも同じ道を通り、順番どおりに届きます。スパイン 4 台が動いているとき、フローは 1 台に 3 本ずつ分かれます。そこでスパインが 1 台故障し、リーフは残り 3 台に全フローを対応させ直します。`,
          )}
        </p>
        <div style={{ display: 'grid', gap: 8 }}>
          <div
            role="radiogroup"
            aria-label={t('The spine that fails', '故障するスパイン')}
            style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}
          >
            <span style={{ fontSize: 13 }}>{t('Spine that fails', '故障するスパイン')}</span>
            {Array.from({ length: PREDICT_FABRIC.spines }, (_, spine) => (
              <button
                key={spine}
                type="button"
                role="radio"
                aria-checked={failedSpine === spine}
                data-testid={`sl-fail-${spine + 1}`}
                disabled={run !== null}
                onClick={() => setFailedSpine(spine)}
                style={lessonChoice(failedSpine === spine)}
              >
                {failedSpine === spine ? '✓ ' : ''}
                {`S${spine + 1}`}
              </button>
            ))}
          </div>
          <div
            role="radiogroup"
            aria-label={t('How the leaf maps a hash', 'ハッシュの対応のさせ方')}
            style={{ display: 'grid', gap: 6 }}
          >
            {ECMP_HASHES.map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={method === id}
                data-testid={`sl-hash-${id}`}
                disabled={run !== null}
                onClick={() => setMethod(id)}
                style={{ ...lessonChoice(method === id), textAlign: 'left' }}
              >
                {method === id ? '✓ ' : ''}
                {id === 'modulo'
                  ? t(
                      'Modulo-N: spine = number mod (spines up)',
                      'モジュロ N：スパイン = 数 mod（動いているスパイン数）',
                    )
                  : t(
                      `Hash-threshold: 0–${HASH_VALUES - 1} cut into equal ranges, one per spine up`,
                      `ハッシュしきい値：0〜${HASH_VALUES - 1} を動いているスパインの数で等分し、範囲ごとに 1 台`,
                    )}
              </button>
            ))}
          </div>
        </div>
        <FabricDrawing
          fabric={PREDICT_FABRIC}
          down={new Set([failedSpine])}
          flows={flows}
          progress={flight.progress}
          moving={flight.moving}
          testId="sl-flows"
        />
      </div>

      <PredictAndSend
        key={`${failedSpine}-${method}`}
        prefix="sl"
        questions={[
          {
            id: 'moved',
            question: {
              en: `S${failedSpine + 1} fails. How many of the ${HASH_VALUES} flows end up on a different spine than before?`,
              ja: `S${failedSpine + 1} が故障しました。${HASH_VALUES} 本のフローのうち、前と別のスパインを通るようになるのは何本？`,
            },
            options: MOVED_OPTIONS.map((count) => ({
              id: String(count),
              label:
                count === onFailed
                  ? {
                      en: `${count}: only the flows that were on S${failedSpine + 1}`,
                      ja: `${count} 本：S${failedSpine + 1} を通っていたフローだけ`,
                    }
                  : count === HASH_VALUES
                    ? { en: `${count}: every flow`, ja: `${count} 本：全部` }
                    : { en: `${count}`, ja: `${count} 本` },
            })),
            answer: sent ? String(movedCount) : undefined,
          },
        ]}
        sendLabel={{
          en: `Fail S${failedSpine + 1} and send`,
          ja: `S${failedSpine + 1} を故障させて送る`,
        }}
        onSend={() => {
          setRun((now) => (now ?? 0) + 1);
          showDiagram('sl-flows');
        }}
        onAgain={() => setRun(null)}
        revealed={sent}
        sending={run !== null && flight.moving}
        why={
          method === 'modulo'
            ? {
                en: `${movedCount} of ${HASH_VALUES}. Only ${onFailed} flows were on S${failedSpine + 1}, but “mod 4” became “mod 3”, so almost every number lands on a different spine: RFC 2992 puts modulo-N’s disruption at (N − 1)/N, here 3/4. A moved flow can see its packets reordered and its TCP state reset by a stateful device; that is why switches use hash-threshold or resilient hashing.`,
                ja: `${HASH_VALUES} 本中 ${movedCount} 本です。S${failedSpine + 1} を通っていたのは ${onFailed} 本だけですが、「mod 4」が「mod 3」に変わるので、ほとんどの数が別のスパインに移ります。RFC 2992 はモジュロ N で動くフローの割合を (N − 1)/N、ここでは 3/4 としています。移ったフローではパケットの順番が入れ替わったり、状態を持つ機器で TCP の状態が失われたりします。だからスイッチはハッシュしきい値やレジリエントハッシュを使います。`,
              }
            : {
                en: `${movedCount} of ${HASH_VALUES}. The ${onFailed} flows on S${failedSpine + 1} must move, and the ranges of the spines next to it grow from ${HASH_VALUES / 4} numbers to ${HASH_VALUES / 3}, taking a few more along. RFC 2992 puts hash-threshold’s disruption between 1/4 and 1/2: least when a middle range goes (S2, S3), most at an end (S1, S4).`,
                ja: `${HASH_VALUES} 本中 ${movedCount} 本です。S${failedSpine + 1} の ${onFailed} 本は移るしかなく、隣のスパインの範囲が ${HASH_VALUES / 4} 個から ${HASH_VALUES / 3} 個に広がるので、さらに何本かが移ります。RFC 2992 はハッシュしきい値で動く割合を 1/4〜1/2 としています。真ん中の範囲（S2・S3）が抜けるときに最も少なく、端（S1・S4）で最も多くなります。`,
              }
        }
      />

      {sent ? (
        <div style={LESSON_CARD} data-testid="sl-flow-table" data-moved={movedCount}>
          <div style={LESSON_LABEL}>{t('Each flow', 'フローごと')}</div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: 'left', color: 'var(--netlab-text-secondary)' }}>
                  <th style={{ padding: 4 }}>{t('Hash', 'ハッシュ')}</th>
                  <th style={{ padding: 4 }}>{t('Before', '故障前')}</th>
                  <th style={{ padding: 4 }}>{t('After', '故障後')}</th>
                  <th style={{ padding: 4 }}>{t('Moved', '移動')}</th>
                </tr>
              </thead>
              <tbody>
                {flows.map((flow) => (
                  <tr
                    key={flow.hash}
                    data-testid={`sl-flow-${flow.hash}`}
                    data-moved={String(flow.moved)}
                  >
                    <td style={{ padding: 4, fontFamily: 'monospace' }}>{flow.hash}</td>
                    <td style={{ padding: 4, fontFamily: 'monospace' }}>{`S${flow.before + 1}`}</td>
                    <td style={{ padding: 4, fontFamily: 'monospace' }}>{`S${flow.after + 1}`}</td>
                    <td style={{ padding: 4 }}>
                      {flow.moved ? t('✗ moved', '✗ 移った') : t('stays', 'そのまま')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p style={{ margin: '8px 0 0', lineHeight: 1.7 }}>
            {t(
              `Either way every flow still reaches L5 through three switches, and each leaf keeps ${capacityLeftPct(PREDICT_FABRIC)} % of its uplink. Below, change the fabric and fail spines to see what that costs.`,
              `どちらでも、どのフローもスイッチ 3 台で L5 に届き、各リーフの上りは ${capacityLeftPct(PREDICT_FABRIC)} % 残ります。下で構成を変え、スパインを故障させて、その代償を見てください。`,
            )}
          </p>
        </div>
      ) : null}

      {revealed ? (
        <div style={LESSON_CARD} data-testid="sl-fabric">
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              {t('Leaves', 'リーフ')}
              <input
                type="range"
                min={2}
                max={12}
                value={leaves}
                data-testid="sl-leaves"
                onChange={(event) => setLeaves(Number(event.target.value))}
                style={{ minHeight: 44 }}
              />
              <span style={{ fontFamily: 'monospace' }}>{leaves}</span>
            </label>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              {t('Spines', 'スパイン')}
              <input
                type="range"
                min={2}
                max={6}
                value={spines}
                data-testid="sl-spines"
                onChange={(event) => {
                  setSpines(Number(event.target.value));
                  setDown(new Set());
                }}
                style={{ minHeight: 44 }}
              />
              <span style={{ fontFamily: 'monospace' }}>{spines}</span>
            </label>
          </div>
          <FabricDrawing fabric={fabric} down={down} onToggle={toggle} />
          <div
            role="group"
            aria-label={t('Fail or repair a spine', 'スパインを故障・復旧させる')}
            style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
          >
            {Array.from({ length: spines }, (_, spine) => (
              <button
                key={spine}
                type="button"
                aria-pressed={down.has(spine)}
                data-testid={`sl-spine-${spine + 1}`}
                onClick={() => toggle(spine)}
                style={down.has(spine) ? SPINE_DOWN_BUTTON : LESSON_BUTTON}
              >
                {down.has(spine)
                  ? t(`S${spine + 1} down`, `S${spine + 1} 故障中`)
                  : t(`S${spine + 1} up`, `S${spine + 1} 稼働中`)}
              </button>
            ))}
          </div>
          <table
            data-testid="sl-facts"
            style={{ borderCollapse: 'collapse', marginTop: 8, fontSize: 13 }}
          >
            <tbody>
              {[
                [t('Links', 'リンク数'), String(links(fabric)), 'links'],
                [
                  t('Paths from one leaf to another', 'リーフ間の経路の数'),
                  String(leafToLeafPaths(fabric)),
                  'paths',
                ],
                [
                  t('Switches crossed, leaf to leaf', 'リーフ間で通るスイッチ'),
                  hops === null ? t('none — cut off', 'なし（切れる）') : String(hops),
                  'hops',
                ],
                [
                  t('Each leaf’s uplink', '各リーフの上り'),
                  `${uplinkGbps(fabric)} Gbit/s (${capacityLeftPct(fabric)} %)`,
                  'uplink',
                ],
                [
                  t(
                    `Oversubscription (${HOST_PORTS} × ${HOST_GBPS} G down, ${UPLINK_GBPS} G per spine up)`,
                    `オーバーサブスクリプション（下り ${HOST_PORTS} × ${HOST_GBPS} G、スパインごとに上り ${UPLINK_GBPS} G）`,
                  ),
                  ratio === null ? '—' : `${Math.round(ratio * 10) / 10} : 1`,
                  'ratio',
                ],
              ].map(([label, value, id]) => (
                <tr key={id}>
                  <td style={{ padding: 4 }}>{label}</td>
                  <td
                    style={{ padding: 4, fontFamily: 'monospace', fontWeight: 700 }}
                    data-testid={`sl-${id}`}
                  >
                    {value}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p style={{ margin: '8px 0 0', lineHeight: 1.7 }}>
            {t(
              'Add leaves and the hop count stays at three; add spines and every leaf gets more capacity. The three-tier design it replaced (access, aggregation, core) put two hops more between servers in different pods than in the same one, and spanning tree left one of each access switch’s two uplinks blocked.',
              'リーフを増やしても通るスイッチは 3 台のまま、スパインを増やせばどのリーフの容量も増えます。これに置き換えられた 3 階層構成（アクセス・集約・コア）では、別のポッドのサーバまでは同じポッドより 2 台多くスイッチを通り、各アクセススイッチの 2 本の上りのうち 1 本はスパニングツリーに止められていました。',
            )}
          </p>
        </div>
      ) : null}

      {revealed && (
        <LessonChallenges lessonId="spine-leaf" challenges={spineLeafChallenges(fabric)} />
      )}
    </div>
  );
}

export default function SpineLeafDemo() {
  return (
    <DemoShell
      title="Spine-leaf fabrics"
      desc="Every leaf linked to every spine: count the paths, the hops, and what a failed spine costs."
    >
      <SpineLeafLesson />
    </DemoShell>
  );
}
