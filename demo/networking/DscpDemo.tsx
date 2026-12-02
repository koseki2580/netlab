import { useMemo } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import { PacketTimeline } from '../../src/components/simulation/PacketTimeline';
import { TraceSummary } from '../../src/components/simulation/TraceSummary';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { LESSON_BUTTON, lessonChoice } from '../components/lessonStyles';
import { LessonChallenges } from '../components/LessonChallenges';
import {
  DSCP_CHOICES,
  dscpChallenges,
  dscpLessonActions,
  dscpObservation,
  dscpTopology,
} from './dscpChallenges';

function DemoInner() {
  const t = useT();
  const { sendPacket, state } = useSimulation();
  const shaperHops = useMemo(
    () => state.traces.flatMap((trace) => trace.hops.filter((hop) => hop.shaperTrace)),
    [state.traces],
  );

  const actions = dscpLessonActions(sendPacket);
  const observation = dscpObservation(state);
  const sent = state.traces.length > 0;

  return (
    <main
      data-lesson-grid=""
      style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 380px', height: '100%' }}
    >
      <div style={{ position: 'relative', minWidth: 0 }}>
        <NetlabCanvas />
      </div>
      <aside
        aria-label={t('DSCP controls', 'DSCP の操作')}
        style={{
          borderLeft: '1px solid var(--netlab-border-subtle)',
          background: 'var(--netlab-bg-panel)',
          color: 'var(--netlab-text-primary)',
          overflow: 'auto',
          padding: 14,
        }}
      >
        <button
          type="button"
          data-testid="dscp-send"
          onClick={() => void actions.sendShaped()}
          style={LESSON_BUTTON}
        >
          {t('Send shaped packets', 'シェーパーを通るパケットを送る')}
        </button>
        <div
          role="group"
          aria-label={t('Send one marked packet', '印を付けたパケットを 1 個送る')}
          style={{ marginTop: 10 }}
        >
          <div style={{ fontSize: 13, marginBottom: 6 }}>
            {t('Send one packet marked:', '印を付けて 1 個送る：')}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {DSCP_CHOICES.map((choice) => (
              <button
                key={choice.dscp}
                type="button"
                data-testid={`dscp-send-marked-${choice.dscp}`}
                onClick={() => void actions.sendMarked(choice.dscp)}
                style={{ ...lessonChoice(false), width: 'auto' }}
              >
                {`${choice.dscp} (${choice.name})`}
              </button>
            ))}
          </div>
        </div>
        <section
          aria-label={t('Shaper decisions', 'シェーパーの判定')}
          data-testid="demo-trace-log"
          style={{ marginTop: 12 }}
        >
          <h2
            style={{
              fontSize: 12,
              letterSpacing: 1,
              margin: '0 0 8px',
              textTransform: 'uppercase',
            }}
          >
            {t('Shaper Decisions', 'シェーパーの判定')}
          </h2>
          {shaperHops.length === 0 ? (
            <p style={{ color: 'var(--netlab-text-secondary)', margin: 0 }}>
              {t('No shaped packet yet.', 'シェーピングされたパケットはまだありません。')}
            </p>
          ) : (
            <ul style={{ display: 'grid', gap: 6, listStyle: 'none', margin: 0, padding: 0 }}>
              {shaperHops.map((hop, index) => (
                <li key={`${hop.step}-${index}`}>
                  {hop.action} {hop.shaperTrace?.classId} dscp {hop.shaperTrace?.dscp}
                </li>
              ))}
            </ul>
          )}
        </section>
        {sent && (
          <div style={{ marginTop: 14 }}>
            <LessonChallenges lessonId="dscp" challenges={dscpChallenges(observation)} />
          </div>
        )}
        <div style={{ marginTop: 14 }}>
          <TraceSummary />
          <PacketTimeline />
        </div>
      </aside>
    </main>
  );
}

export default function DscpDemo() {
  const topology = useMemo(() => dscpTopology(), []);

  return (
    <DemoShell
      title="DSCP Shaping"
      desc="Classify best-effort and EF-marked packets into per-link DRR queues and inspect shaper annotations."
    >
      <NetlabProvider topology={topology}>
        <SimulationProvider>
          <DemoInner />
        </SimulationProvider>
      </NetlabProvider>
    </DemoShell>
  );
}
