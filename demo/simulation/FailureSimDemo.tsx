import { useEffect } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { useNetlabContext } from '../../src/components/NetlabContext';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import { LessonCanvas, LessonPanel, LessonSplit } from '../components/LessonPanel';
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
  failureLessonActions,
  failureObservation,
  failureSimChallenges,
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
// Toggle R-2 down → packet arrives at R-2 but drops with node-down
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
 * How the lesson builds its engine: on the main thread, the same engine the
 * challenge tests drive headless. (Toggling a failure sends the last request
 * again under `autoRecompute`; the worker engine now remembers that request too,
 * REQ-452, so the main thread is a choice for parity with the tests, not a fix.)
 */
export const FAILURE_SIM_ENGINE_OPTIONS = { useMainThread: true } as const;

// ── Inner component ──────────────────────────────────────────────────────────

function FailureSimDemoInner() {
  const t = useT();
  const { sendPacket, state, animationSpeed, setAnimationSpeed } = useSimulation();
  const { topology } = useNetlabContext();
  const { failureState } = useFailure();

  // The Client's request, sent once as the lesson opens; each failure toggled
  // sends it again. The same action the challenge tests call.
  useEffect(() => {
    if (state.status !== 'idle') return;
    void failureLessonActions(topology, sendPacket).send();
  }, []);

  const downCount =
    failureState.downNodeIds.size +
    failureState.downEdgeIds.size +
    failureState.downInterfaceIds.size;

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
        defaultWidth={320}
        style={{
          background: 'var(--netlab-bg-primary)',
          borderLeft: '1px solid var(--netlab-bg-surface)',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div style={{ flex: 1, overflow: 'hidden', padding: 12 }}>
          <FailureTogglePanel />
        </div>

        {/* Goals from the start, and the routers' tables the hints ask about. */}
        <div
          style={{
            flexShrink: 0,
            maxHeight: '45%',
            overflowY: 'auto',
            padding: 12,
            borderTop: '1px solid var(--netlab-bg-surface)',
            display: 'grid',
            gap: 12,
          }}
        >
          <LessonChallenges
            lessonId="failure"
            challenges={failureSimChallenges(failureObservation(state, topology))}
          />
          <RouteTablePanel />
        </div>

        <div style={{ height: 1, background: 'var(--netlab-bg-surface)', flexShrink: 0 }} />

        <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--netlab-bg-surface)' }}>
          <label
            style={{
              display: 'block',
              fontSize: 10,
              color: 'var(--netlab-text-secondary)',
              fontFamily: 'monospace',
            }}
          >
            {t('SPEED:', '速さ:')} {animationSpeed}ms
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

        <div style={{ flex: 1, overflow: 'hidden' }}>
          <StepControls />
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}

// ── Main export ──────────────────────────────────────────────────────────────

export default function FailureSimDemo() {
  return (
    <DemoShell
      title="Failure Injection"
      desc="Toggle failures and watch packets recompute, reroute, or drop"
    >
      <NetlabProvider topology={TOPOLOGY}>
        <FailureProvider>
          <SimulationProvider
            autoRecompute
            useMainThread={FAILURE_SIM_ENGINE_OPTIONS.useMainThread}
          >
            <FailureSimDemoInner />
          </SimulationProvider>
        </FailureProvider>
      </NetlabProvider>
    </DemoShell>
  );
}
