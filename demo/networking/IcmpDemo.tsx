import { useMemo, useState } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { useNetlabContext } from '../../src/components/NetlabContext';
import { HopInspector } from '../../src/components/simulation/HopInspector';
import { PacketTimeline } from '../../src/components/simulation/PacketTimeline';
import { useJourneyInFlight } from '../../src/components/simulation/usePacketInFlight';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import { LessonCanvas, LessonPanel, LessonSplit } from '../components/LessonPanel';
import {
  LESSON_BUTTON,
  LESSON_CARD,
  LESSON_LABEL,
  LESSON_TEAL_BUTTON,
  LESSON_TEAL_BUTTON_DISABLED,
  lessonChoice,
  predictionMark,
} from '../components/lessonStyles';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import DemoShell from '../DemoShell';
import { useGalleryLocale, useT } from '../localeContext';
import {
  ICMP_CASES,
  ICMP_CODES,
  ICMP_SENDER,
  icmpTopology,
  readIcmpOutcome,
  type IcmpKind,
  type IcmpOutcome,
} from './icmpLesson';
import { LessonChallenges } from '../components/LessonChallenges';
import { useViewport } from '../../src/utils/useViewport';
import { diagramNotesCss, diagramNotesLines } from '../exercises/ui/diagramNotes';
import {
  ICMP_OWN_DESTINATIONS,
  ICMP_OWN_TTLS,
  icmpChallenges,
  icmpLessonActions,
  icmpObservation,
} from './icmpChallenges';

const TOPOLOGY = icmpTopology();

const KIND_WORDS: Record<IcmpKind, readonly [string, string]> = {
  'echo-reply': ['Echo Reply', 'Echo Reply（エコー応答）'],
  'time-exceeded': ['Time Exceeded', 'Time Exceeded（時間超過）'],
  'net-unreachable': [
    'Destination Unreachable — network',
    'Destination Unreachable — ネットワーク到達不能',
  ],
  'host-unreachable': [
    'Destination Unreachable — host',
    'Destination Unreachable — ホスト到達不能',
  ],
  'frag-needed': [
    'Destination Unreachable — fragmentation needed',
    'Destination Unreachable — 断片化が必要',
  ],
  nothing: ['Nothing comes back', '何も返ってこない'],
};
const KINDS: readonly IcmpKind[] = [
  'echo-reply',
  'time-exceeded',
  'net-unreachable',
  'host-unreachable',
  'frag-needed',
  'nothing',
];

const PANEL_STYLE: React.CSSProperties = {
  background: 'var(--netlab-bg-primary)',
  borderLeft: '1px solid var(--netlab-bg-surface)',
  padding: 12,
  display: 'grid',
  gap: 12,
  alignContent: 'start',
};

const codeOf = (kind: IcmpKind) =>
  kind === 'nothing' ? '' : ` (type ${ICMP_CODES[kind].type}, code ${ICMP_CODES[kind].code})`;

/** One situation at a time: predict what comes back, send, read it (REQ-368). */
function IcmpSteps() {
  const t = useT();
  const locale = useGalleryLocale();
  const { engine, isRecomputing } = useSimulation();
  const { topology } = useNetlabContext();
  const [index, setIndex] = useState(0);
  const [guess, setGuess] = useState<IcmpKind | null>(null);
  const [outcome, setOutcome] = useState<IcmpOutcome | null>(null);
  const [sending, setSending] = useState(false);
  const [right, setRight] = useState<boolean[]>([]);
  const step = ICMP_CASES[index];
  const word = (kind: IcmpKind) => KIND_WORDS[kind][locale === 'ja' ? 1 : 0];
  // The answer waits until the packet has been seen coming back (REQ-591).
  const inFlight = useJourneyInFlight();
  const revealed = outcome !== null && !inFlight;

  // The same action the challenge tests call.
  const actions = icmpLessonActions(engine, topology);

  const send = async () => {
    if (!step || !guess) return;
    setSending(true);
    try {
      const trace = await actions.send(step.id);
      const seen = trace ? readIcmpOutcome(trace, ICMP_SENDER) : { kind: 'nothing' as const };
      setOutcome(seen);
      setRight((previous) => [...previous, seen.kind === guess]);
    } finally {
      setSending(false);
    }
  };

  if (!step) {
    return (
      <div style={LESSON_CARD} data-testid="icmp-summary">
        <div style={LESSON_LABEL}>{t('Your predictions', '予想の結果')}</div>
        <p
          style={{ margin: 0, fontWeight: 700 }}
        >{`${right.filter(Boolean).length} / ${ICMP_CASES.length}`}</p>
        <table style={{ marginTop: 8, borderCollapse: 'collapse', width: '100%', fontSize: 14 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: 'var(--netlab-text-secondary)' }}>
              <th style={{ padding: 4 }}>{t('Message', 'メッセージ')}</th>
              <th style={{ padding: 4 }}>type / code</th>
              <th style={{ padding: 4 }}>{t('Sent by', '送るのは')}</th>
            </tr>
          </thead>
          <tbody>
            {(
              [
                'echo-reply',
                'time-exceeded',
                'net-unreachable',
                'host-unreachable',
                'frag-needed',
              ] as const
            ).map((kind) => (
              <tr key={kind}>
                <td style={{ padding: 4 }}>{word(kind)}</td>
                <td
                  style={{ padding: 4, fontFamily: 'monospace' }}
                >{`${ICMP_CODES[kind].type} / ${ICMP_CODES[kind].code}`}</td>
                <td style={{ padding: 4 }}>
                  {kind === 'echo-reply'
                    ? t('the destination', '宛先')
                    : t('the router that cannot go on', '先へ進めなかったルータ')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <button
          type="button"
          data-testid="icmp-again"
          style={{ ...LESSON_BUTTON, marginTop: 10 }}
          onClick={() => {
            setIndex(0);
            setRight([]);
            setGuess(null);
            setOutcome(null);
          }}
        >
          {t('Start again', 'もう一度')}
        </button>
      </div>
    );
  }

  return (
    <div style={LESSON_CARD} data-testid="icmp-step" data-case={step.id}>
      <div style={LESSON_LABEL}>{`${index + 1} / ${ICMP_CASES.length}`}</div>
      <p data-testid="icmp-situation" style={{ margin: 0, lineHeight: 1.7, fontWeight: 700 }}>
        {step.situation[locale]}
      </p>
      <p style={{ margin: '8px 0', color: 'var(--netlab-text-secondary)' }}>
        {t(
          'First predict: what comes back to Host A?',
          'まず予想してください：Host A に何が返ってくる？',
        )}
      </p>
      <div
        role="radiogroup"
        aria-label={t('Your prediction', '予想')}
        style={{ display: 'grid', gap: 6 }}
      >
        {KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            role="radio"
            aria-checked={guess === kind}
            data-testid={`icmp-guess-${kind}`}
            disabled={outcome !== null}
            onClick={() => setGuess(kind)}
            style={{
              ...lessonChoice(guess === kind),
              textAlign: 'left',
              // After the send, only options that are neither picked nor the answer step back,
              // in secondary text that still reads at 4.5:1 (REQ-424d, REQ-427).
              ...(revealed && guess !== kind && outcome.kind !== kind
                ? { color: 'var(--netlab-text-secondary)' }
                : {}),
            }}
          >
            {predictionMark(kind, guess, revealed ? outcome.kind : undefined, revealed)}
            {word(kind)}
          </button>
        ))}
      </div>
      {outcome === null ? (
        <button
          type="button"
          data-testid="icmp-send"
          disabled={!guess || sending || isRecomputing}
          style={{ ...(guess ? LESSON_TEAL_BUTTON : LESSON_TEAL_BUTTON_DISABLED), marginTop: 10 }}
          onClick={() => void send()}
        >
          {guess ? t('Send it', '送ってみる') : t('Predict first', '先に予想を選んでください')}
        </button>
      ) : !revealed ? (
        <p data-testid="icmp-sending" role="status" style={{ margin: '10px 0 0', fontWeight: 700 }}>
          {t('Sending… watch the diagram.', '送っています…図を見てください。')}
        </p>
      ) : (
        <div
          data-testid="icmp-result"
          data-kind={outcome.kind}
          data-right={String(outcome.kind === guess)}
          role="status"
          style={{ marginTop: 10 }}
        >
          <p style={{ margin: 0, fontWeight: 700 }}>
            {outcome.kind === guess
              ? t('As you predicted. ', '予想どおりです。')
              : t('Not what you predicted. ', '予想とちがいました。')}
          </p>
          <p data-testid="icmp-message" style={{ margin: '4px 0', fontFamily: 'monospace' }}>
            {outcome.kind === 'nothing'
              ? word('nothing')
              : `${outcome.fromDevice} (${outcome.from}) → Host A: ${word(outcome.kind)}${codeOf(outcome.kind)}${outcome.mtu ? `, next-hop MTU ${outcome.mtu}` : ''}`}
          </p>
          <p style={{ margin: '4px 0 0', lineHeight: 1.7 }}>{step.explain[locale]}</p>
          <button
            type="button"
            data-testid="icmp-next"
            style={{ ...LESSON_TEAL_BUTTON, marginTop: 10 }}
            onClick={() => {
              setIndex((previous) => previous + 1);
              setGuess(null);
              setOutcome(null);
            }}
          >
            {t('Next situation', '次の場面へ')}
          </button>
        </div>
      )}
    </div>
  );
}

const DESTINATION_WORDS: Record<(typeof ICMP_OWN_DESTINATIONS)[number], readonly [string, string]> =
  {
    '203.0.113.10': ['Host B', 'Host B'],
    '198.51.100.7': ['an address on another network', '別のネットワークのアドレス'],
    '203.0.113.99': [
      'another address on Host B’s network',
      'Host B と同じネットワークの別のアドレス',
    ],
  };

/**
 * The learner's own send (REQ-449): pick a destination, a TTL and a size, send,
 * and read what comes back. Only these sends count for the challenges.
 */
function IcmpOwnSendCard({ onSent }: { onSent: (packetId: string | null) => void }) {
  const t = useT();
  const locale = useGalleryLocale();
  const { engine, isRecomputing } = useSimulation();
  const { topology } = useNetlabContext();
  const [dstIp, setDstIp] = useState<string>(ICMP_OWN_DESTINATIONS[0]);
  const [ttl, setTtl] = useState<number>(64);
  const [big, setBig] = useState(false);
  const [outcome, setOutcome] = useState<IcmpOutcome | null>(null);
  const [sending, setSending] = useState(false);
  const word = (kind: IcmpKind) => KIND_WORDS[kind][locale === 'ja' ? 1 : 0];
  const actions = icmpLessonActions(engine, topology);
  const inFlight = useJourneyInFlight();

  const send = async () => {
    setSending(true);
    try {
      const trace = await actions.sendOwn({ dstIp, ttl, big });
      onSent(trace?.packetId ?? null);
      setOutcome(trace ? readIcmpOutcome(trace, ICMP_SENDER) : { kind: 'nothing' });
    } finally {
      setSending(false);
    }
  };

  const ROW: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 6 };
  return (
    <div style={LESSON_CARD} data-testid="icmp-own">
      <div style={LESSON_LABEL}>{t('Your own send', '自分で送る')}</div>
      <p style={{ margin: '0 0 8px', lineHeight: 1.7 }}>
        {t(
          'Choose where Host A sends, with which TTL and how big, then send. The challenges below count only these sends.',
          '宛先、TTL、大きさを選んで、Host A から送ってください。下の挑戦で数えるのは、ここからの送信だけです。',
        )}
      </p>
      <div
        role="radiogroup"
        aria-label={t('Destination', '宛先')}
        style={{ display: 'grid', gap: 6 }}
      >
        {ICMP_OWN_DESTINATIONS.map((ip) => (
          <button
            key={ip}
            type="button"
            role="radio"
            aria-checked={dstIp === ip}
            data-testid={`icmp-own-dst-${ip}`}
            onClick={() => setDstIp(ip)}
            style={{ ...lessonChoice(dstIp === ip), textAlign: 'left' }}
          >
            {`${ip} — ${DESTINATION_WORDS[ip][locale === 'ja' ? 1 : 0]}`}
          </button>
        ))}
      </div>
      <div role="radiogroup" aria-label="TTL" style={{ ...ROW, marginTop: 8 }}>
        {ICMP_OWN_TTLS.map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={ttl === value}
            data-testid={`icmp-own-ttl-${value}`}
            onClick={() => setTtl(value)}
            style={lessonChoice(ttl === value)}
          >
            {`TTL ${value}`}
          </button>
        ))}
      </div>
      <div role="radiogroup" aria-label={t('Size', '大きさ')} style={{ ...ROW, marginTop: 8 }}>
        {([false, true] as const).map((value) => (
          <button
            key={String(value)}
            type="button"
            role="radio"
            aria-checked={big === value}
            data-testid={`icmp-own-size-${value ? 'big' : 'small'}`}
            onClick={() => setBig(value)}
            style={lessonChoice(big === value)}
          >
            {value
              ? t('1,500 bytes, Don’t Fragment set', '1,500 バイト（断片化禁止 DF 付き）')
              : t('a small ping', '小さな ping')}
          </button>
        ))}
      </div>
      <button
        type="button"
        data-testid="icmp-own-send"
        disabled={sending || isRecomputing}
        style={{ ...LESSON_TEAL_BUTTON, marginTop: 10 }}
        onClick={() => void send()}
      >
        {t('Send', '送る')}
      </button>
      {outcome && inFlight && (
        <p data-testid="icmp-own-sending" role="status" style={{ margin: '8px 0 0' }}>
          {t('Sending… watch the diagram.', '送っています…図を見てください。')}
        </p>
      )}
      {outcome && !inFlight && (
        <p
          data-testid="icmp-own-result"
          data-kind={outcome.kind}
          role="status"
          style={{ margin: '8px 0 0', fontFamily: 'monospace' }}
        >
          {outcome.kind === 'nothing'
            ? word('nothing')
            : `${outcome.fromDevice} (${outcome.from}) → Host A: ${word(outcome.kind)}${codeOf(outcome.kind)}${outcome.mtu ? `, next-hop MTU ${outcome.mtu}` : ''}`}
        </p>
      )}
    </div>
  );
}

/** The challenges, shown from the start; only the learner's own send can reach them. */
function IcmpChallengesCard({ ownSendId }: { ownSendId: string | null }) {
  const { state } = useSimulation();
  const { topology } = useNetlabContext();
  const inFlight = useJourneyInFlight();
  return (
    <LessonChallenges
      lessonId="icmp"
      pending={inFlight}
      challenges={icmpChallenges(icmpObservation(state, topology, ownSendId))}
    />
  );
}

const CANVAS_SCOPE = '[data-testid="netlab-canvas"]';

function IcmpLesson() {
  const t = useT();
  const locale = useGalleryLocale();
  const { isNarrow } = useViewport();
  const topology = useMemo(() => TOPOLOGY, []);
  const [ownSendId, setOwnSendId] = useState<string | null>(null);
  return (
    <NetlabProvider topology={topology}>
      {/* The main-thread engine: the DF send reads its trace back at once. */}
      <SimulationProvider useMainThread>
        <LessonSplit pinned>
          <LessonCanvas
            canvas={
              <>
                {/* Each router's addresses, which the results and traceroute name (REQ-512).
                    On a phone they do not fit under the boxes: they are listed in the panel. */}
                {!isNarrow && <style>{diagramNotesCss(topology, CANVAS_SCOPE)}</style>}
                <NetlabCanvas />
              </>
            }
          />
          <LessonPanel defaultWidth={460} maxWidth={720} style={PANEL_STYLE}>
            <div style={LESSON_CARD}>
              <div style={LESSON_LABEL}>ICMP</div>
              <p style={{ margin: 0, lineHeight: 1.7 }}>
                {t(
                  'ICMP is how the network answers back: the destination answers a ping, and a router that cannot carry a packet tells the sender why. Predict each answer, then send and read it.',
                  'ICMP は、ネットワークが「返事」をするしくみです。宛先は ping に答え、パケットを先へ運べなかったルータは、その理由を送り主に知らせます。それぞれの返事を予想してから、送って確かめてください。',
                )}
              </p>
            </div>
            {isNarrow && (
              <div
                data-testid="icmp-address-legend"
                style={{ ...LESSON_CARD, fontFamily: 'monospace', fontSize: 13 }}
              >
                {diagramNotesLines(topology, locale === 'ja' ? 'ja' : 'en').map((line) => (
                  <div key={line}>{line}</div>
                ))}
              </div>
            )}
            <IcmpSteps />
            <IcmpOwnSendCard onSent={setOwnSendId} />
            <IcmpChallengesCard ownSendId={ownSendId} />
            {/* Each hop's TTL, and the chosen hop in full (REQ-592, REQ-593). */}
            <div
              data-testid="lesson-trace-timeline"
              style={{
                height: 320,
                border: '1px solid var(--netlab-bg-surface)',
                borderRadius: 10,
                overflow: 'hidden',
              }}
            >
              <PacketTimeline holdUnreached showTtl />
            </div>
            <div data-testid="lesson-hop-details" style={{ overflowX: 'auto' }}>
              <HopInspector holdUnreached />
            </div>
          </LessonPanel>
        </LessonSplit>
      </SimulationProvider>
    </NetlabProvider>
  );
}

export default function IcmpDemo() {
  return (
    <DemoShell
      title="ICMP and traceroute"
      desc="What the network answers back, and why: predict, send and read four ICMP messages"
    >
      <IcmpLesson />
    </DemoShell>
  );
}
