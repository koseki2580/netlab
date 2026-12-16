import { useCallback, useState } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { useNetlabContext } from '../../src/components/NetlabContext';
import { NetlabProvider as LibraryNetlabProvider } from '../../src/components/NetlabProvider';
import { useJourneyInFlight } from '../../src/components/simulation/usePacketInFlight';
import type { BasicPrediction } from '../basic/basicLessons';
import { PredictAndSend } from '../networking/PredictAndSend';
import {
  LessonCanvas,
  LessonPanel,
  LessonSplit,
  usePhoneTopology,
  type PhonePositions,
} from './LessonPanel';
import { buildUdpPacket } from '../../src/layers/l4-transport/udpPacketBuilder';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import type { NetworkTopology } from '../../src/types/topology';
import { useT } from '../localeContext';
import { isNeighborLookupHop, packetEnd, packetLeg } from '../../src/types/simulation';

/**
 * The one task a small lesson sets, with the answer it produced.
 *
 * The three shapes lessons — two devices, a switched LAN, a star — were a
 * picture and nothing else: a beginner opened the lesson tagged "はじめて" and
 * found no button, no instruction and no result. This is the course's own
 * shape (goal → one action → what it means) lifted out so those lessons can
 * use it: a lesson that says what to try, does it, and explains what happened.
 */
/** A sentence in both languages; the task panel shows the chosen one. */
export interface Bilingual {
  en: string;
  ja: string;
}

export interface LessonTaskProps {
  /** One line: what the learner is about to see. */
  goal: Bilingual;
  /** Device the packet leaves from, and the one it is addressed to. */
  from: string;
  to: string;
  /** Asked before the send, answered from its trace (REQ-690). */
  prediction: BasicPrediction;
  /** Plain-language explanation shown once the packet has run. */
  takeaway: Bilingual;
}

const CARD: React.CSSProperties = {
  background: 'var(--netlab-bg-primary)',
  border: '1px solid var(--netlab-bg-surface)',
  borderRadius: 10,
  padding: 12,
  color: 'var(--netlab-text-primary)',
  fontFamily: 'monospace',
  fontSize: 12,
  lineHeight: 1.7,
};

export function LessonTask({ goal, from, to, prediction, takeaway }: LessonTaskProps) {
  const t = useT();
  const { topology } = useNetlabContext();
  const { sendPacket, state, engine } = useSimulation();
  const [sentId, setSentId] = useState<string | null>(null);
  const inFlight = useJourneyInFlight();

  const send = useCallback(async () => {
    const source = topology.nodes.find((node) => node.id === from);
    const destination = topology.nodes.find((node) => node.id === to);
    if (!source?.data.ip || !destination?.data.ip) return;
    engine.reset();
    const packet = buildUdpPacket({
      srcNodeId: from,
      dstNodeId: to,
      srcIp: source.data.ip,
      dstIp: destination.data.ip,
      srcPort: 40000,
      dstPort: 7,
      payload: { layer: 'raw', data: 'hello' },
      ...(typeof source.data.mac === 'string' ? { srcMac: source.data.mac } : {}),
      ...(typeof destination.data.mac === 'string' ? { dstMac: destination.data.mac } : {}),
    });
    setSentId(packet.id);
    await sendPacket(packet);
  }, [engine, from, sendPacket, to, topology.nodes]);

  const trace = state.traces.find((candidate) => candidate.packetId === sentId);
  // The packet is watched to its end before anything says how it went.
  const revealed = trace !== undefined && !inFlight;
  // Where the packet itself ended, not the ICMP sent back about a drop.
  const lastHop = trace ? packetEnd(trace) : undefined;
  const arrived = lastHop?.event === 'deliver';
  // The devices the packet itself went through, in order. A hop count would
  // say "6" on a three-device diagram, and the trace also records the address
  // lookup that goes back and forth first; neither is what the learner sees.
  const path = (trace ? packetLeg(trace) : [])
    .filter((hop) => !isNeighborLookupHop(hop))
    .map((hop) => hop.nodeLabel)
    .filter((label, index, labels) => Boolean(label) && label !== labels[index - 1]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={CARD} data-testid="lesson-task-goal">
        {t(goal.en, goal.ja)}
      </div>
      <PredictAndSend
        prefix="lesson-task"
        questions={[
          {
            id: prediction.id,
            question: prediction.question,
            options: prediction.options,
            answer: trace ? prediction.answer(trace, topology) : undefined,
          },
        ]}
        sendLabel={{ en: 'Send a packet', ja: 'パケットを送る' }}
        onSend={() => void send()}
        onAgain={() => setSentId(null)}
        revealed={revealed}
        sending={sentId !== null && !revealed}
        why={trace ? prediction.why(trace, topology) : undefined}
      />
      {revealed && lastHop ? (
        <div
          data-testid="lesson-task-outcome"
          data-arrived={arrived ? 'yes' : 'no'}
          style={{
            ...CARD,
            borderColor: arrived ? 'var(--netlab-accent-green)' : 'var(--netlab-accent-orange)',
          }}
        >
          <strong>
            {arrived
              ? t('It arrived.', '届きました。')
              : t('It did not arrive.', '届きませんでした。')}
          </strong>
          <div data-testid="lesson-task-path" style={{ color: 'var(--netlab-text-secondary)' }}>
            {t('Path: ', '通った機器: ')}
            {path.join(' → ')}
          </div>
          <p style={{ margin: '8px 0 0' }}>{t(takeaway.en, takeaway.ja)}</p>
        </div>
      ) : null}
    </div>
  );
}

/**
 * A small lesson laid out the way the others are: the diagram, and beside it
 * the one task it sets. Rendered inside `DemoShell`, so the task reads the
 * learner's language.
 */
export function TaskLesson({
  topology,
  phonePositions,
  pinnedShare,
  ...task
}: LessonTaskProps & {
  topology: NetworkTopology;
  /** Where the devices stand on a phone, when three to a row would draw links through them. */
  phonePositions?: PhonePositions;
  /** The diagram's share of a phone's height, for a drawing with more rows than most (REQ-603). */
  pinnedShare?: number;
}) {
  const arranged = usePhoneTopology(topology, phonePositions);
  return (
    <LibraryNetlabProvider key={arranged.layout} topology={arranged.topology}>
      <SimulationProvider>
        <LessonSplit pinned>
          <LessonCanvas
            canvas={<NetlabCanvas />}
            {...(pinnedShare === undefined ? {} : { pinnedShare })}
          />
          <LessonPanel defaultWidth={360}>
            <div style={{ padding: 12 }}>
              <LessonTask {...task} />
            </div>
          </LessonPanel>
        </LessonSplit>
      </SimulationProvider>
    </LibraryNetlabProvider>
  );
}
