import { useEffect, useRef, useState } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { useNetlabContext } from '../../src/components/NetlabContext';
import { NetlabProvider } from '../../src/components/NetlabProvider';
import {
  LessonCanvas,
  LessonPanel,
  LessonSplit,
  usePhoneTopology,
  type PhonePositions,
} from '../components/LessonPanel';
import { useJourneyInFlight } from '../../src/components/simulation/usePacketInFlight';
import { LessonText, PredictAndSend } from '../networking/PredictAndSend';
import { RouteTablePanel } from '../../src/components/controls/RouteTable';
import { FailureTogglePanel } from '../../src/components/simulation/FailureTogglePanel';
import { StepControls } from '../../src/components/simulation/StepControls';
import { FailureProvider, useFailure } from '../../src/simulation/FailureContext';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import type { NetworkTopology } from '../../src/types/topology';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { LessonChallenges } from '../components/LessonChallenges';
import {
  FAILURE_OPTIONS,
  failureAnswer,
  failureLessonActions,
  failureSimChallenges,
  failureWhy,
} from '../networking/failureSimChallenges';

// ────────────────────────────────────────────────────────────────────────────
// Diamond topology with primary and backup paths:
//
//   client-1 (10.0.0.10)
//       | e1
//   router-1 (eth0: 10.0.0.1/24, eth1: 172.16.0.1/30, eth2: 172.17.0.1/30)
//       | e2 (primary)        | e3 (backup)
//   router-2                router-3
//   (eth0: 172.16.0.2/30)   (eth0: 172.17.0.2/30)
//   (eth1: 203.0.113.1/24)  (eth1: 203.0.113.2/24)
//       | e4                  | e5
//              server-1 (203.0.113.10)
//
// Route tables:
//   R-1: 203.0.113.0/24 via 172.16.0.2 (primary, metric=1)
//        0.0.0.0/0        via 172.17.0.2 (fallback, metric=5)
//   R-2: 203.0.113.0/24 direct
//   R-3: 203.0.113.0/24 direct
//
// Toggle e2 down → R-1 falls back to its default route via R-3 and still delivers;
//   cutting R-1↔R-3 as well leaves R-1 with no route → no-route drop at R-1
// Toggle R-2 down → R-1's ARP for 172.16.0.2 goes unanswered and R-1 drops it (arp-no-reply);
//   if R-1 learned R-2's MAC on an earlier send, it asks nothing and the packet is lost at R-2 (node-down)
// ────────────────────────────────────────────────────────────────────────────

const TOPOLOGY: NetworkTopology = {
  nodes: [
    {
      id: 'client-1',
      type: 'client',
      position: { x: 300, y: 40 },
      data: { label: 'Client', role: 'client', layerId: 'l7', ip: '10.0.0.10' },
    },
    {
      id: 'router-1',
      type: 'router',
      position: { x: 300, y: 180 },
      data: {
        label: 'R-1',
        role: 'router',
        layerId: 'l3',
        interfaces: [
          {
            id: 'eth0',
            name: 'eth0',
            ipAddress: '10.0.0.1',
            prefixLength: 24,
            macAddress: '00:00:00:01:00:00',
          },
          {
            id: 'eth1',
            name: 'eth1',
            ipAddress: '172.16.0.1',
            prefixLength: 30,
            macAddress: '00:00:00:01:00:01',
          },
          {
            id: 'eth2',
            name: 'eth2',
            ipAddress: '172.17.0.1',
            prefixLength: 30,
            macAddress: '00:00:00:01:00:02',
          },
        ],
        staticRoutes: [
          { destination: '10.0.0.0/24', nextHop: 'direct' },
          { destination: '172.16.0.0/30', nextHop: 'direct' },
          { destination: '172.17.0.0/30', nextHop: 'direct' },
          { destination: '203.0.113.0/24', nextHop: '172.16.0.2' }, // primary via R-2
          { destination: '0.0.0.0/0', nextHop: '172.17.0.2' }, // fallback via R-3
        ],
      },
    },
    {
      id: 'router-2',
      type: 'router',
      position: { x: 140, y: 340 },
      data: {
        label: 'R-2',
        role: 'router',
        layerId: 'l3',
        interfaces: [
          {
            id: 'eth0',
            name: 'eth0',
            ipAddress: '172.16.0.2',
            prefixLength: 30,
            macAddress: '00:00:00:02:00:00',
          },
          {
            id: 'eth1',
            name: 'eth1',
            ipAddress: '203.0.113.1',
            prefixLength: 24,
            macAddress: '00:00:00:02:00:01',
          },
        ],
        staticRoutes: [
          { destination: '172.16.0.0/30', nextHop: 'direct' },
          { destination: '203.0.113.0/24', nextHop: 'direct' },
          { destination: '10.0.0.0/24', nextHop: '172.16.0.1' },
          { destination: '0.0.0.0/0', nextHop: '172.16.0.1' },
        ],
      },
    },
    {
      id: 'router-3',
      type: 'router',
      position: { x: 460, y: 340 },
      data: {
        label: 'R-3',
        role: 'router',
        layerId: 'l3',
        interfaces: [
          {
            id: 'eth0',
            name: 'eth0',
            ipAddress: '172.17.0.2',
            prefixLength: 30,
            macAddress: '00:00:00:03:00:00',
          },
          {
            id: 'eth1',
            name: 'eth1',
            ipAddress: '203.0.113.2',
            prefixLength: 24,
            macAddress: '00:00:00:03:00:01',
          },
        ],
        staticRoutes: [
          { destination: '172.17.0.0/30', nextHop: 'direct' },
          { destination: '203.0.113.0/24', nextHop: 'direct' },
          { destination: '10.0.0.0/24', nextHop: '172.17.0.1' },
          { destination: '0.0.0.0/0', nextHop: '172.17.0.1' },
        ],
      },
    },
    {
      id: 'server-1',
      type: 'server',
      position: { x: 300, y: 500 },
      data: { label: 'Server', role: 'server', layerId: 'l7', ip: '203.0.113.10' },
    },
  ],
  edges: [
    { id: 'e1', source: 'client-1', target: 'router-1' },
    { id: 'e2', source: 'router-1', target: 'router-2' },
    { id: 'e3', source: 'router-1', target: 'router-3' },
    { id: 'e4', source: 'router-2', target: 'server-1' },
    { id: 'e5', source: 'router-3', target: 'server-1' },
  ],
  areas: [],
  routeTables: new Map(),
};

export const FAILURE_SIM_DEMO_TOPOLOGY = TOPOLOGY;

/**
 * The diamond on a phone. Three to a row in reading order put the Client
 * between R-2 and R-1, and their link was drawn through it. Close enough that
 * the diamond, as wide as the phone, is drawn with its names 7.5px high or
 * more: 125 apart it was too wide, and they were about 6px.
 */
const PHONE_POSITIONS: PhonePositions = {
  'client-1': { x: 0, y: 55 },
  'router-1': { x: 110, y: 55 },
  'router-2': { x: 220, y: 0 },
  'router-3': { x: 220, y: 110 },
  'server-1': { x: 330, y: 55 },
};

/**
 * How the lesson builds its engine: on the main thread, the same engine the
 * challenge tests drive headless.
 */
export const FAILURE_SIM_ENGINE_OPTIONS = { useMainThread: true } as const;

// ── Inner component ──────────────────────────────────────────────────────────

function FailureSimDemoInner() {
  const t = useT();
  const { engine, sendPacket, state, animationSpeed, setAnimationSpeed } = useSimulation();
  const { topology } = useNetlabContext();
  const { failureState } = useFailure();
  // The learner's send, and the failures it was sent under: toggling another
  // one makes it a different question (REQ-693).
  const [run, setRun] = useState<{ id: string | null; failures: typeof failureState } | null>(null);
  const inFlight = useJourneyInFlight();
  const current = run?.failures === failureState ? run : null;
  const trace = current
    ? state.traces.find((candidate) => candidate.packetId === current.id)
    : undefined;
  const revealed = trace !== undefined && !inFlight;
  const sending = current !== null && !revealed;
  const observation = { trace: trace ?? null, topology };

  // The last request's path leaves the diagram once the network has changed.
  const firstFailures = useRef(failureState);
  useEffect(() => {
    if (firstFailures.current === failureState) return;
    firstFailures.current = failureState;
    engine.reset();
  }, [engine, failureState]);

  // The same action the challenge tests call.
  const send = async () => {
    const failures = failureState;
    setRun({ id: null, failures });
    engine.reset();
    await failureLessonActions(topology, sendPacket).send();
    setRun({ id: engine.getState().currentTraceId, failures });
  };

  const downCount =
    failureState.downNodeIds.size +
    failureState.downEdgeIds.size +
    failureState.downInterfaceIds.size;
  const [round, setRound] = useState({ failures: failureState, count: 0 });
  if (round.failures !== failureState) {
    setRound({ failures: failureState, count: round.count + 1 });
  }

  return (
    <LessonSplit pinned>
      <LessonCanvas
        style={{ flex: 1, position: 'relative' }}
        canvas={
          <>
            <NetlabCanvas />
            {downCount > 0 && (
              <div style={{ position: 'absolute', top: 12, left: 12 }}>
                <span
                  style={{
                    fontSize: 11,
                    color: 'var(--netlab-accent-red)',
                    fontFamily: 'monospace',
                  }}
                >
                  {t(
                    `${downCount} failure${downCount > 1 ? 's' : ''} active`,
                    `障害が ${downCount} 件起きています`,
                  )}
                </span>
              </div>
            )}
          </>
        }
      />

      <LessonPanel
        defaultWidth={380}
        maxWidth={640}
        style={{
          background: 'var(--netlab-bg-primary)',
          borderLeft: '1px solid var(--netlab-bg-surface)',
        }}
      >
        <div style={{ display: 'grid', gap: 12, padding: 12, alignContent: 'start' }}>
          <LessonText testId="lesson-brief">
            {t(
              'R-1 knows two ways to the Server. Switch off a device, a link or an interface, read R-1’s routes below, and predict where the Client’s request ends. The first time, try it with nothing broken.',
              'R-1 は Server への道を 2 つ知っています。機器・リンク・インタフェースのどれかを切り、下の R-1 の経路を読んで、Client のリクエストがどうなるかを予想してください。最初は、何も壊さずに試しましょう。',
            )}
          </LessonText>
          <FailureTogglePanel />
          <PredictAndSend
            key={round.count}
            prefix="failure"
            questions={[
              {
                id: 'end',
                question: {
                  en: 'With the network as it is now, what happens to the Client’s next request?',
                  ja: '今のネットワークで、Client が次に送るリクエストはどうなるでしょう？',
                },
                options: FAILURE_OPTIONS,
                answer: failureAnswer(observation),
              },
            ]}
            sendLabel={{ en: 'Send the request', ja: 'リクエストを送る' }}
            onSend={() => void send()}
            onAgain={() => setRun(null)}
            revealed={revealed}
            sending={sending}
            why={failureWhy(observation)}
          />
          <RouteTablePanel />
          <LessonChallenges
            lessonId="failure"
            pending={sending}
            challenges={failureSimChallenges(observation)}
          />
          {revealed && (
            <div>
              <StepControls />
              <label
                style={{
                  display: 'block',
                  padding: '8px 12px',
                  fontSize: 12,
                  color: 'var(--netlab-text-secondary)',
                }}
              >
                {t('Playback, per step:', '再生の速さ（1 ステップ）:')} {animationSpeed}ms
                <input
                  type="range"
                  min={50}
                  max={2000}
                  step={50}
                  value={animationSpeed}
                  onChange={(event) => setAnimationSpeed(Number(event.target.value))}
                  style={{ width: '100%', marginTop: 4 }}
                />
              </label>
            </div>
          )}
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}

// ── Main export ──────────────────────────────────────────────────────────────

export default function FailureSimDemo() {
  const arranged = usePhoneTopology(TOPOLOGY, PHONE_POSITIONS);
  return (
    <DemoShell
      title="Failure Injection"
      desc="Break a device or a link, predict where the request ends, and send it"
    >
      <NetlabProvider key={arranged.layout} topology={arranged.topology}>
        <FailureProvider>
          <SimulationProvider useMainThread={FAILURE_SIM_ENGINE_OPTIONS.useMainThread}>
            <FailureSimDemoInner />
          </SimulationProvider>
        </FailureProvider>
      </NetlabProvider>
    </DemoShell>
  );
}
