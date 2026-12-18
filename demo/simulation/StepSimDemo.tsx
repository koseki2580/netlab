import { useState } from 'react';
import { NetlabProvider } from '../../src/components/NetlabProvider';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import { StepControls } from '../../src/components/simulation/StepControls';
import { PacketStructureViewer } from '../../src/components/simulation/PacketStructureViewer';
import { usePacketInFlight } from '../../src/components/simulation/usePacketInFlight';
import {
  LessonCanvas,
  LessonPanel,
  LessonSplit,
  LessonStepBar,
  usePhoneTopology,
} from '../components/LessonPanel';
import { LESSON_CARD, LESSON_LABEL, lessonChoice } from '../components/lessonStyles';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { PredictGate } from './PredictGate';
import {
  STEP_DESTINATIONS,
  STEP_LESSON_TOPOLOGY,
  STEP_PHONE_POSITIONS,
  STEP_ROUTES,
  r1Decision,
  stepPacket,
  stepWhy,
} from './stepSimLesson';

const CELL = { padding: '3px 8px 3px 0' } as const;

const ROW_OPTIONS = STEP_ROUTES.map(({ id, destination, router }) => ({
  id,
  label: { en: `${destination} → ${router}`, ja: `${destination} → ${router}` },
}));

function StepSimDemoInner() {
  const { engine, sendPacket, state } = useSimulation();
  const t = useT();
  const [dstIp, setDstIp] = useState<string>(STEP_DESTINATIONS[0].ip);
  const [sent, setSent] = useState(false);

  const trace = state.traces.find((item) => item.packetId === state.currentTraceId);
  const moving = usePacketInFlight(
    sent && state.currentStep >= 0 ? `${state.currentTraceId}:${state.currentStep}` : null,
  );
  const decision = trace ? r1Decision(trace) : null;
  const decided = sent && decision !== null && state.currentStep >= decision.step && !moving;

  const send = async () => {
    setSent(true);
    // Light only the links travelled: the whole path would show R-1's choice before it is made.
    engine.setHighlightMode('path');
    await sendPacket(stepPacket(dstIp));
    // The packet waits at the Client: the learner moves it.
    engine.step();
  };
  const startOver = () => {
    engine.clear();
    setSent(false);
  };

  return (
    <LessonSplit pinned>
      {/* Three rows of devices: at 46% of a phone their names were about 6px high. */}
      <LessonCanvas
        canvas={<NetlabCanvas minimap={false} pathHighlight="travelled" />}
        pinnedShare={0.54}
      />
      <LessonStepBar />
      <LessonPanel
        defaultWidth={480}
        maxWidth={700}
        style={{
          background: 'var(--netlab-bg-primary)',
          borderLeft: '1px solid var(--netlab-bg-surface)',
        }}
      >
        <div
          style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, padding: 12 }}
        >
          <div data-testid="lesson-brief" style={{ ...LESSON_CARD, fontSize: 13, lineHeight: 1.7 }}>
            <div data-testid="lesson-lead" style={{ fontSize: 15, fontWeight: 700 }}>
              {t(
                'Several rows can match. Which one does a router use?',
                '一致する行がいくつもあるとき、ルータはどれを使うでしょう？',
              )}
            </div>
            <div data-testid="step-lpm-brief">
              {t(
                'A row matches when the first bits of the destination are the same as the row’s: /24 compares 24 bits, /0 compares none. Of the rows that match, the router uses the one with the longest prefix (longest prefix match).',
                '宛先の先頭のビットが行のものと同じなら、その行は「一致」します。/24 なら 24 ビットを比べ、/0 なら何も比べません。一致した行のうち、プレフィックスがいちばん長い行をルータは使います（最長一致）。',
              )}
            </div>
          </div>

          <div style={LESSON_CARD}>
            <div style={LESSON_LABEL}>
              {t('1. Where does the Client send?', '1. Client はどこへ送る？')}
            </div>
            <div
              role="radiogroup"
              aria-label={t('Destination', '宛先')}
              style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}
            >
              {STEP_DESTINATIONS.map((destination) => (
                <button
                  key={destination.ip}
                  type="button"
                  role="radio"
                  aria-checked={dstIp === destination.ip}
                  data-testid={`step-destination-${destination.nodeId}`}
                  disabled={sent}
                  style={lessonChoice(dstIp === destination.ip)}
                  onClick={() => setDstIp(destination.ip)}
                >
                  {dstIp === destination.ip ? '✓ ' : ''}
                  {destination.ip}
                </button>
              ))}
            </div>
            <div style={{ ...LESSON_LABEL, margin: '12px 0 6px' }}>
              {t('2. R-1’s route table', '2. R-1 の経路表')}
            </div>
            <table
              data-testid="step-r1-routes"
              style={{ borderCollapse: 'collapse', fontFamily: 'monospace', fontSize: 13 }}
            >
              <thead>
                <tr style={{ textAlign: 'left', color: 'var(--netlab-text-secondary)' }}>
                  <th style={CELL}>{t('Destination', '宛先')}</th>
                  <th style={CELL}>{t('Next hop', 'ネクストホップ')}</th>
                </tr>
              </thead>
              <tbody>
                {STEP_ROUTES.map((route) => (
                  <tr key={route.id}>
                    <td style={CELL}>{route.destination}</td>
                    <td style={CELL}>
                      {route.nextHop} ({route.router})
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ marginTop: 6, fontSize: 12, color: 'var(--netlab-text-secondary)' }}>
              {t(
                'It also has the networks it is connected to (10.0.0.0/24 and three /30 links); none of them matches these destinations. 203.0.113.128/25 covers .128 to .255.',
                'ほかに、直接つながるネットワーク（10.0.0.0/24 と /30 のリンク 3 本）の行もありますが、どの宛先にも一致しません。203.0.113.128/25 は .128〜.255 の範囲です。',
              )}
            </div>
          </div>

          <PredictGate
            prefix="step"
            runTestId="step-send"
            question={{
              en: `3. Which row will R-1 use for ${dstIp}?`,
              ja: `3. ${dstIp} 宛てに、R-1 はどの行を使うでしょう？`,
            }}
            options={ROW_OPTIONS}
            answer={decision?.id}
            phase={!sent ? 'ready' : decided ? 'done' : 'running'}
            runLabel={{ en: 'Send the packet', ja: 'パケットを送る' }}
            busyLabel={{
              en: 'Sent: step it to R-1',
              ja: '送信済み：R-1 まで進めてください',
            }}
            why={decision ? stepWhy(dstIp, decision) : undefined}
            onRun={() => void send()}
            onAgain={startOver}
          />

          {sent ? (
            <div style={{ border: '1px solid var(--netlab-border-strong)', borderRadius: 10 }}>
              <StepControls />
            </div>
          ) : null}
          {sent ? (
            <div style={{ fontSize: 13, lineHeight: 1.7 }}>
              {t(
                'Step on to the server if you like: R-2, R-3 and R-4 look up their own tables the same way. The next lesson, Trace Inspector, reads what changes in a packet from hop to hop.',
                'そのままサーバまで進めてもかまいません。R-2・R-3・R-4 も、自分の経路表を同じように引きます。次のレッスン「通信の詳細を見る」では、ホップごとにパケットの何が変わるかを読みます。',
              )}
            </div>
          ) : null}
          {sent ? <PacketStructureViewer /> : null}
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}

export default function StepSimDemo() {
  const phone = usePhoneTopology(STEP_LESSON_TOPOLOGY, STEP_PHONE_POSITIONS);
  return (
    <DemoShell
      title="Step-by-Step Simulation"
      desc="Predict which route a router uses, then step the packet and see."
    >
      <NetlabProvider key={phone.layout} topology={phone.topology}>
        <SimulationProvider>
          <StepSimDemoInner />
        </SimulationProvider>
      </NetlabProvider>
    </DemoShell>
  );
}
