import { useMemo, useState } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { PacketTimeline } from '../../src/components/simulation/PacketTimeline';
import { TraceSummary } from '../../src/components/simulation/TraceSummary';
import { useJourneyInFlight } from '../../src/components/simulation/usePacketInFlight';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import DemoShell from '../DemoShell';
import { LessonChallenges } from '../components/LessonChallenges';
import { LessonCanvas, LessonPanel, LessonSplit } from '../components/LessonPanel';
import { LESSON_CARD, LESSON_LABEL, lessonChoice } from '../components/lessonStyles';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import { useT } from '../localeContext';
import { LessonText, PredictAndSend } from './PredictAndSend';
import {
  DSCP_CHOICES,
  dscpChallenges,
  dscpLessonActions,
  dscpName,
  dscpObservation,
  dscpTopology,
  dscpWhy,
  shaperClasses,
} from './dscpChallenges';

const CELL = { padding: '2px 10px 2px 0', fontWeight: 400, textAlign: 'left' } as const;

function DemoInner() {
  const t = useT();
  const { sendPacket, state } = useSimulation();
  const inFlight = useJourneyInFlight();
  const [dscp, setDscp] = useState<number>(34);
  const [sent, setSent] = useState(false);
  const observation = dscpObservation(state);
  const { shaped } = observation;
  const revealed = sent && !inFlight && shaped !== null;
  const classes = shaperClasses();
  // A packet still travelling has not been sorted yet, as far as the learner has seen.
  const decided = (inFlight ? state.traces.slice(0, -1) : state.traces).flatMap((trace) => {
    const hop = trace.hops.find((candidate) => candidate.shaperTrace);
    return hop?.shaperTrace ? [hop.shaperTrace] : [];
  });

  return (
    <LessonSplit pinned>
      <LessonCanvas canvas={<NetlabCanvas />} />
      <LessonPanel
        defaultWidth={420}
        maxWidth={640}
        style={{
          borderLeft: '1px solid var(--netlab-border-subtle)',
          background: 'var(--netlab-bg-panel)',
          color: 'var(--netlab-text-primary)',
        }}
      >
        <div
          style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, padding: 14 }}
        >
          <LessonText testId="lesson-brief">
            <strong>{t('One number decides the queue', '1 つの数がキューを決める')}</strong>
            <div>
              {t(
                'Every IP packet carries a DSCP, a number from 0 to 63 (RFC 2474). It changes nothing by itself: each router does what it is configured to do with it. R1 sorts packets onto the R1 → R2 link into these two queues:',
                'IP パケットはどれも DSCP という 0〜63 の数を運びます（RFC 2474）。数そのものは何もしません。各ルータが、設定されたとおりに扱います。R1 は、R1 → R2 のリンクへ送るパケットを次の 2 つのキューに分けます。',
              )}
            </div>
            <table data-testid="dscp-classes" style={{ borderCollapse: 'collapse', marginTop: 6 }}>
              <thead>
                <tr style={{ color: 'var(--netlab-text-secondary)' }}>
                  <th style={CELL}>{t('Queue', 'キュー')}</th>
                  <th style={CELL}>{t('Takes DSCP', '受け取る DSCP')}</th>
                  <th style={CELL}>{t('Share of the link', '回線の割合')}</th>
                </tr>
              </thead>
              <tbody>
                {classes.map((klass) => (
                  <tr key={klass.id}>
                    <td style={{ ...CELL, fontFamily: 'monospace' }}>{klass.id}</td>
                    <td style={CELL}>
                      {klass.default
                        ? t('everything else (default)', 'それ以外のすべて（既定）')
                        : klass.dscp.join(', ')}
                    </td>
                    <td style={CELL}>{klass.weightPct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ marginTop: 6 }}>
              {t(
                'The shares count only while both queues have packets waiting; a packet alone on the link gets all of it.',
                '割合が効くのは、両方のキューでパケットが待っているときだけです。回線に 1 個しかなければ、そのパケットが全部使えます。',
              )}
            </div>
          </LessonText>
          <div style={{ ...LESSON_CARD, fontSize: 13 }}>
            <div style={LESSON_LABEL}>
              {t('Mark the packet (DSCP)', 'パケットに付ける印（DSCP）')}
            </div>
            <div
              role="radiogroup"
              aria-label={t('Mark the packet (DSCP)', 'パケットに付ける印（DSCP）')}
              style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
            >
              {DSCP_CHOICES.map((choice) => (
                <button
                  key={choice.dscp}
                  type="button"
                  role="radio"
                  aria-checked={dscp === choice.dscp}
                  data-testid={`dscp-mark-${choice.dscp}`}
                  disabled={inFlight}
                  onClick={() => {
                    setDscp(choice.dscp);
                    setSent(false);
                  }}
                  style={lessonChoice(dscp === choice.dscp)}
                >
                  {dscp === choice.dscp ? '✓ ' : ''}
                  {`${choice.dscp} (${choice.name})`}
                </button>
              ))}
            </div>
          </div>
          <PredictAndSend
            // Another marking is another question.
            key={dscp}
            prefix="dscp"
            questions={[
              {
                id: 'queue',
                question: {
                  en: `The Client sends one packet marked ${dscp} (${dscpName(dscp)}). Which queue does R1 put it in?`,
                  ja: `Client が ${dscp}（${dscpName(dscp)}）の印を付けたパケットを 1 個送ります。R1 はどちらのキューに入れるでしょう？`,
                },
                options: classes.map((klass) => ({
                  id: klass.id,
                  label: klass.default
                    ? { en: `${klass.id} (best effort)`, ja: `${klass.id}（ベストエフォート）` }
                    : { en: `${klass.id} (expedited)`, ja: `${klass.id}（優先）` },
                })),
                answer: sent ? shaped?.classId : undefined,
              },
            ]}
            sendLabel={{ en: 'Send the packet', ja: 'パケットを送る' }}
            onSend={() => {
              setSent(true);
              void dscpLessonActions(sendPacket).sendMarked(dscp);
            }}
            onAgain={() => setSent(false)}
            revealed={revealed}
            sending={sent && !revealed}
            why={revealed && shaped ? dscpWhy(shaped) : undefined}
          />
          <section
            aria-label={t('Shaper decisions', 'シェーパーの判定')}
            data-testid="demo-trace-log"
            style={{ ...LESSON_CARD, fontSize: 13 }}
          >
            <div style={LESSON_LABEL}>{t('What R1 decided', 'R1 の判定')}</div>
            {decided.length === 0 ? (
              <p style={{ color: 'var(--netlab-text-secondary)', margin: 0 }}>
                {t('No packet sorted yet.', 'まだ分けたパケットはありません。')}
              </p>
            ) : (
              <ol style={{ display: 'grid', gap: 4, margin: 0, paddingLeft: 20 }}>
                {decided.map((decision, index) => (
                  <li key={index}>
                    {t(
                      `DSCP ${decision.dscp} (${dscpName(decision.dscp)}) went into queue ${decision.classId}`,
                      `DSCP ${decision.dscp}（${dscpName(decision.dscp)}）は ${decision.classId} のキューへ`,
                    )}
                  </li>
                ))}
              </ol>
            )}
          </section>
          <LessonChallenges
            lessonId="dscp"
            challenges={dscpChallenges(observation)}
            pending={inFlight}
          />
          {revealed ? (
            <div>
              <TraceSummary holdUnreached />
              <PacketTimeline holdUnreached />
            </div>
          ) : null}
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}

export default function DscpDemo() {
  const topology = useMemo(() => dscpTopology(), []);

  return (
    <DemoShell
      title="DSCP Shaping"
      desc="Mark a packet, predict which queue the router gives it, and send it."
    >
      <NetlabProvider topology={topology}>
        <SimulationProvider>
          <DemoInner />
        </SimulationProvider>
      </NetlabProvider>
    </DemoShell>
  );
}
