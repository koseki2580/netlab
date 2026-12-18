import { useState } from 'react';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { LessonCanvas, LessonNote, LessonPanel, LessonSplit } from '../components/LessonPanel';
import { useNetlabContext } from '../../src/components/NetlabContext';
import { SimulationControls } from '../../src/components/simulation/SimulationControls';
import { useJourneyInFlight } from '../../src/components/simulation/usePacketInFlight';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { PredictAndSend } from '../networking/PredictAndSend';
import { STEP_SIM_TOPOLOGY, buildStepSimPacket } from './stepSimShared';
import { TraceInspectorColumn } from './TraceInspectorColumn';
import { MAC_OPTIONS, TTL_OPTIONS, traceAnswers, traceWhy } from './traceInspectorLesson';

function TraceInspectorDemoInner() {
  const { topology } = useNetlabContext();
  const { engine, sendPacket, state } = useSimulation();
  const t = useT();
  // The learner's send (REQ-720): nothing goes until a prediction is made.
  // `id` is the engine's trace once it has made one.
  const [run, setRun] = useState<{ id: string | null } | null>(null);
  const inFlight = useJourneyInFlight();
  const trace = run ? state.traces.find((candidate) => candidate.packetId === run.id) : undefined;
  const revealed = trace !== undefined && !inFlight;
  const sending = run !== null && !revealed;
  const answers = traceAnswers(trace, topology);

  const send = async () => {
    const packet = buildStepSimPacket(topology);
    if (!packet) return;
    setRun({ id: null });
    await sendPacket(packet);
    setRun({ id: engine.getState().currentTraceId });
  };

  return (
    <LessonSplit pinned>
      <LessonCanvas canvas={<NetlabCanvas />}>
        <LessonNote
          data-testid="lesson-brief"
          style={{
            position: 'absolute',
            top: 12,
            left: 12,
            maxWidth: 420,
            padding: '10px 12px',
            borderRadius: 10,
            background: 'color-mix(in srgb, var(--netlab-bg-primary) 90%, transparent)',
            border: '1px solid rgba(148, 163, 184, 0.2)',
            color: 'var(--netlab-text-primary)',
            fontSize: 13,
            lineHeight: 1.6,
            zIndex: 20,
          }}
        >
          <div data-testid="lesson-lead" style={{ fontSize: 15, fontWeight: 700 }}>
            {t(
              'Read what changes in one packet at each hop, and what does not.',
              '1 つのパケットの、ホップごとに変わるところと変わらないところを見ます。',
            )}
          </div>
          <div data-testid="trace-ttl-brief">
            {t(
              'TTL: the Client sends the packet with TTL 64, and a router takes 1 off each time it forwards it.',
              'TTL：Client はパケットを TTL 64 で送り、ルータは転送するたびに 1 減らします。',
            )}
          </div>
          <div data-testid="trace-mac-brief">
            {t(
              'MAC addresses belong to one link: a router puts the packet in a new frame for the next link.',
              'MAC アドレスは 1 本のリンクの中だけで使います。ルータは次のリンク用に、パケットを新しいフレームに入れ直します。',
            )}
          </div>
          <div style={{ color: 'var(--netlab-text-secondary)', marginTop: 4 }}>
            {t(
              'The same network and packet as Step-by-Step, which showed R-1 choosing a route. Predict, send, and once the packet has stopped press a row of the timeline to open that hop.',
              '「1ホップずつ進める」と同じネットワークとパケットです。あちらは R-1 の経路の選び方を見ました。予想して送り、パケットが止まったらタイムラインの行を押すと、そのホップの詳細が開きます。',
            )}
          </div>
        </LessonNote>
      </LessonCanvas>

      <LessonPanel
        defaultWidth={420}
        maxWidth={700}
        style={{
          background: 'var(--netlab-bg-primary)',
          borderLeft: '1px solid var(--netlab-bg-surface)',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
          <div style={{ padding: '12px 12px 0' }}>
            <PredictAndSend
              prefix="trace"
              questions={[
                {
                  id: 'ttl',
                  question: {
                    en: 'What TTL does the packet have when it reaches the Server?',
                    ja: 'Server に着いたとき、パケットの TTL はいくつでしょう？',
                  },
                  options: TTL_OPTIONS,
                  answer: answers.ttl,
                },
                {
                  id: 'mac',
                  question: {
                    en: 'Whose MAC address is the source of the frame the Server gets?',
                    ja: 'Server が受け取るフレームの送り元 MAC アドレスは、だれのものでしょう？',
                  },
                  options: MAC_OPTIONS,
                  answer: answers.mac,
                },
              ]}
              sendLabel={{ en: 'Send the packet', ja: 'パケットを送る' }}
              onSend={() => void send()}
              onAgain={() => setRun(null)}
              revealed={revealed}
              sending={sending}
              why={traceWhy(trace, topology)}
            />
          </div>
          {/* The record of the packet, once it has been seen to arrive. */}
          {revealed ? <TraceInspectorColumn /> : null}

          {/* Replaying the recorded packet; a new send goes through the prediction. */}
          {revealed ? <SimulationControls showSend={false} /> : null}
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}

export default function TraceInspectorDemo() {
  return (
    <DemoShell
      title="Trace Inspector"
      desc="Inspect the full packet trace, per-hop routing decisions, and terminal drop reasons"
    >
      <NetlabProvider topology={STEP_SIM_TOPOLOGY}>
        <SimulationProvider>
          <TraceInspectorDemoInner />
        </SimulationProvider>
      </NetlabProvider>
    </DemoShell>
  );
}
