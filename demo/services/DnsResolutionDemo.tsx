import { useEffect, useState } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { dnsLabTopology } from '../../src/services/dnsFixture';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import {
  LessonCanvas,
  LessonPanel,
  LessonPinned,
  LessonSplit,
  usePhoneTopology,
  type PhonePositions,
} from '../components/LessonPanel';
import {
  LESSON_CARD,
  LESSON_LABEL,
  LESSON_TEAL_BUTTON,
  LESSON_TEAL_BUTTON_DISABLED,
  lessonChoice,
  predictionMark,
} from '../components/lessonStyles';
import { useNetlabContext } from '../../src/components/NetlabContext';
import { NetlabProvider } from '../../src/components/NetlabProvider';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { LessonChallenges } from '../components/LessonChallenges';
import {
  dnsResolutionChallenges,
  dnsResolutionLessonActions,
  dnsResolutionObservation,
  type DnsResolutionObservation,
} from './dnsResolutionChallenges';
import {
  describeStep,
  serverNotes,
  stepTerms,
  termText,
  type DnsServerNote,
} from './dnsResolutionLesson';
import { useTraceWalk } from '../components/traceWalk';
import { useViewport } from '../../src/utils/useViewport';

/** Time per hop while a lookup's messages play on the diagram (REQ-520). */
const WALK_HOP_MS = 400;

const TOPOLOGY = dnsLabTopology();

const TEXT: React.CSSProperties = {
  color: 'var(--netlab-text-primary)',
  fontFamily: 'monospace',
  fontSize: 12,
  lineHeight: 1.6,
};
const NOTE: React.CSSProperties = { ...TEXT, color: 'var(--netlab-text-secondary)' };

const LOOKUPS = [
  { id: 'first', client: 'client', name: 'www.example.com' },
  { id: 'cached', client: 'client-b', name: 'www.example.com' },
  { id: 'missing', client: 'client', name: 'nope.example.com' },
  { id: 'missing-cached', client: 'client-b', name: 'nope.example.com' },
] as const;

/** The servers a learner can guess the resolver asks first, by node id (REQ-598). */
const GUESSES = [
  { id: 'root', label: 'Root' },
  { id: 'com', label: 'com' },
  { id: 'example', label: 'example.com' },
] as const;
type Guess = (typeof GUESSES)[number]['id'];

const CANVAS_SCOPE = '[data-testid="netlab-canvas"]';

/**
 * Where each server's note sits: in the empty space beside the box, away from
 * the other servers' notes and inside the drawing, so the canvas does not cut
 * it off. Root and example.com have the space to their right; com, at the
 * right edge, has it above, to its left.
 */
const NOTE_PLACE: Record<string, string> = {
  root: 'left:calc(100% + 4px);top:20%;',
  com: 'right:0;bottom:calc(100% + 4px);text-align:right;',
  example: 'left:calc(100% + 4px);top:20%;',
};

/**
 * What each server asked in the current lookup did, drawn beside its box as
 * generated content on the library's own box, so it moves and zooms with it
 * (REQ-600). The message list says the same in full.
 */
function serverNotesCss(
  notes: readonly DnsServerNote[],
  idOf: (label: string) => string | undefined,
  t: (en: string, ja: string) => string,
): string {
  return notes
    .map((note) => {
      const id = idOf(note.server);
      if (!id) return '';
      const text =
        note.kind === 'referral'
          ? t(`doesn’t know → ask ${note.zone}`, `知らない → ${note.zone} に聞いて`)
          : note.kind === 'answer'
            ? t('knows → answers', '知っている → 答える')
            : t('no such name', 'その名前はない');
      // Two short lines, what it knows and where it sends the resolver, so the
      // note fits beside a box on a phone. `\A` is a line break in CSS.
      const content = JSON.stringify(text.replace(' → ', '\n→ ')).replace(/\\n/g, '\\A ');
      return (
        `${CANVAS_SCOPE} [data-id=${JSON.stringify(id)}] [data-testid="topology-node"]::after{` +
        `content:${content};position:absolute;${NOTE_PLACE[id] ?? NOTE_PLACE.root}` +
        'white-space:pre;pointer-events:none;padding:2px 6px;z-index:1;' +
        'border-radius:6px;border:1px solid var(--netlab-accent-cyan);' +
        'background:var(--netlab-bg-panel);color:var(--netlab-text-primary);' +
        'font:700 11px/1.3 system-ui,sans-serif;}'
      );
    })
    .join('\n');
}

function DnsLesson() {
  const t = useT();
  const { isNarrow } = useViewport();
  const { engine, state, simulateDns, isRecomputing } = useSimulation();
  const { topology } = useNetlabContext();
  const [observation, setObservation] = useState<DnsResolutionObservation | null>(null);
  // The lookup whose last message has arrived on the diagram: the challenges
  // read it, so they change only once the walk is over (REQ-520).
  const [settled, setSettled] = useState<DnsResolutionObservation | null>(null);
  const [busy, setBusy] = useState(false);
  const [guess, setGuess] = useState<Guess | null>(null);
  const walk = useTraceWalk(WALK_HOP_MS);
  // A message is listed once it has been delivered on the diagram.
  const delivered = new Set(state.traces.slice(0, walk.delivered).map((trace) => trace.packetId));
  const steps = observation?.steps.filter((step) => delivered.has(step.packetId)) ?? null;
  const terms = observation ? stepTerms(observation.steps) : [];
  const done = observation !== null && !walk.walking;
  useEffect(() => {
    if (done) setSettled(observation);
  }, [done, observation]);
  // The prediction is marked once the first lookup has played to its end.
  const revealed = settled !== null;
  const resolver = topology.nodes.find((node) => node.id === 'resolver')?.data.label ?? 'Resolver';
  const idOf = (label: string) => topology.nodes.find((node) => node.data.label === label)?.id;

  const run = async (client: string, name: string) => {
    setBusy(true);
    try {
      walk.finish();
      await dnsResolutionLessonActions(engine, simulateDns).lookup(client, name);
      setObservation(dnsResolutionObservation(engine));
      walk.start();
    } finally {
      setBusy(false);
    }
  };

  const label = (id: string) =>
    ({
      first: t('PC looks up www.example.com', 'PC が www.example.com を引く'),
      cached: t('then PC-B looks it up too', '続けて PC-B も引く'),
      missing: t('PC looks up nope.example.com', 'PC が nope.example.com を引く'),
      'missing-cached': t('then PC-B looks that up too', '続けて PC-B もそれを引く'),
    })[id] ?? id;

  // The plain sentence, the prediction and the lookups: beside the diagram on
  // a wide screen, directly under it on a phone (REQ-597, REQ-598).
  const actions = (
    <>
      <div style={{ ...TEXT, fontFamily: 'inherit', fontSize: 14 }} data-testid="dns-intro">
        {t(
          'Your PC asks a resolver for a name’s address, and the resolver finds it by asking DNS servers in turn.',
          'PC は名前のアドレスをリゾルバに聞き、リゾルバが DNS サーバーに順に聞いて見つけてきます。',
        )}
      </div>
      {/* Answered before the first lookup, marked once it has played (REQ-598). */}
      <div
        role="radiogroup"
        aria-labelledby="dns-predict-question"
        style={{ display: 'grid', gap: 6, marginTop: 8 }}
      >
        <div id="dns-predict-question" style={{ ...TEXT, fontFamily: 'inherit', fontWeight: 700 }}>
          {t('Predict: where does the resolver ask first?', '予想：リゾルバは最初にどこへ聞く？')}
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {GUESSES.map((choice) => (
            <button
              key={choice.id}
              type="button"
              role="radio"
              aria-checked={guess === choice.id}
              data-testid={`dns-guess-${choice.id}`}
              disabled={observation !== null}
              onClick={() => setGuess(choice.id)}
              style={{
                ...lessonChoice(guess === choice.id),
                flex: '1 1 0',
                marginBottom: 0,
                padding: '6px 8px',
                ...(revealed && guess !== choice.id && choice.id !== 'root'
                  ? { color: 'var(--netlab-text-secondary)' }
                  : {}),
              }}
            >
              {predictionMark<Guess>(choice.id, guess, 'root', revealed)}
              {choice.label}
            </button>
          ))}
        </div>
      </div>
      {guess === null ? (
        <div data-testid="dns-predict-first" style={NOTE}>
          {t('Choose your prediction first.', '先に予想を選んでください。')}
        </div>
      ) : null}
      {revealed && guess !== null ? (
        <div
          data-testid="dns-predict-result"
          data-right={String(guess === 'root')}
          role="status"
          style={{ ...TEXT, fontFamily: 'inherit', fontWeight: 700 }}
        >
          {guess === 'root'
            ? t('As you predicted. ', '予想どおりです。')
            : t('Not what you predicted. ', '予想とちがいました。')}
          {t(
            'A resolver with nothing remembered always starts at the root.',
            '何も覚えていないリゾルバは、いつもルートから聞き始めます。',
          )}
        </div>
      ) : null}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 4 }}>
        {LOOKUPS.map((lookup) => {
          const disabled = guess === null || busy || isRecomputing;
          return (
            <button
              key={lookup.id}
              type="button"
              data-testid={`dns-lookup-${lookup.id}`}
              style={{
                ...(guess === null ? LESSON_TEAL_BUTTON_DISABLED : LESSON_TEAL_BUTTON),
                marginBottom: 0,
              }}
              disabled={disabled}
              onClick={() => void run(lookup.client, lookup.name)}
            >
              {label(lookup.id)}
            </button>
          );
        })}
      </div>
    </>
  );

  return (
    // Pinned on a phone: the plain sentence, the prediction and the lookups
    // sit in the bar under a diagram that stays on screen while a lookup
    // plays (REQ-597).
    <LessonSplit pinned>
      <style>{serverNotesCss(serverNotes(steps ?? [], resolver), idOf, t)}</style>
      {/* Three rows of devices: a larger share of a phone's height than a
          one-row lesson's, so names and server notes stay readable (REQ-603). */}
      <LessonCanvas
        pinnedShare={DNS_PINNED_SHARE}
        canvas={
          // On a phone the diagram's own zoom controls and overview took a
          // third of the pinned diagram and left the names unreadably small.
          <NetlabCanvas
            holdUnreached
            {...(isNarrow ? { controls: false, minimap: false, fitViewPadding: 0.01 } : {})}
          />
        }
      />
      {isNarrow ? <LessonPinned>{actions}</LessonPinned> : null}
      <LessonPanel
        defaultWidth={480}
        maxWidth={760}
        style={{
          background: 'var(--netlab-bg-primary)',
          borderLeft: '1px solid var(--netlab-bg-surface)',
          padding: 12,
          display: 'grid',
          gap: 12,
          alignContent: 'start',
          overflowY: 'auto',
        }}
      >
        {isNarrow ? null : (
          <div style={LESSON_CARD}>
            <div style={LESSON_LABEL}>{t('How a name is found', '名前の見つけ方')}</div>
            {actions}
          </div>
        )}
        <div style={LESSON_CARD}>
          <div style={LESSON_LABEL}>{t('Messages on the wire', '実際に流れたメッセージ')}</div>
          {steps === null ? (
            <div style={NOTE}>{t('Nothing looked up yet.', 'まだ何も引いていません。')}</div>
          ) : (
            <ol data-testid="dns-steps" style={{ ...TEXT, margin: 0, paddingLeft: 20 }}>
              {steps.map((step, index) => (
                <li key={`${index}-${step.from}`} data-testid={`dns-step-${index + 1}`}>
                  {describeStep(step, t)}
                  {/* Each term once, where it is first seen (REQ-599). */}
                  {(terms[index] ?? []).map((term) => (
                    <div
                      key={term}
                      data-testid={`dns-term-${term}`}
                      style={{
                        ...NOTE,
                        fontFamily: 'inherit',
                        margin: '2px 0 4px',
                        paddingLeft: 8,
                        borderLeft: '3px solid var(--netlab-accent-cyan)',
                      }}
                    >
                      {termText(term, t)}
                    </div>
                  ))}
                </li>
              ))}
            </ol>
          )}
          {walk.walking ? (
            <div data-testid="dns-watching" style={{ ...NOTE, marginTop: 6 }}>
              {t(
                'Watch the diagram: each message is listed here once it arrives.',
                '図を見てください。メッセージは届いたときにここに並びます。',
              )}
            </div>
          ) : null}
          {walk.walking ? (
            <button
              type="button"
              data-testid="dns-show-all"
              style={{ ...LESSON_TEAL_BUTTON, marginTop: 6 }}
              onClick={walk.finish}
            >
              {t('Show all messages now', 'すべてのメッセージを今すぐ表示')}
            </button>
          ) : null}
          {steps !== null && done ? (
            <div data-testid="dns-step-count" style={{ ...NOTE, marginTop: 6 }}>
              {steps.length <= 2
                ? t(
                    'The resolver asked nobody: it answered from its cache.',
                    'リゾルバはだれにも聞かず、キャッシュから答えました。',
                  )
                : t(
                    `The resolver asked ${(steps.length - 2) / 2} servers.`,
                    `リゾルバは ${(steps.length - 2) / 2} 台のサーバーに聞きました。`,
                  )}
            </div>
          ) : null}
          <div style={{ ...NOTE, marginTop: 6 }}>
            {t(
              'The cache is kept for the life of this page. Real resolvers also retry, use TCP for large answers and check DNSSEC; this one does not.',
              'キャッシュはこのページを開いているあいだ残ります。実際のリゾルバは再送や、大きな答えのための TCP、DNSSEC の検証もしますが、ここでは扱いません。',
            )}
          </div>
        </div>
        {settled !== null ? (
          <LessonChallenges
            lessonId="dns-resolution"
            challenges={dnsResolutionChallenges(settled)}
          />
        ) : null}
      </LessonPanel>
    </LessonSplit>
  );
}

/** The pinned diagram's share of a phone's height (REQ-603). */
const DNS_PINNED_SHARE = 0.48;

/**
 * As on a wide screen, R1 in the middle with each server on a side of its own
 * (REQ-600), closer together so the names stay readable.
 */
const PHONE_POSITIONS: PhonePositions = {
  client: { x: 0, y: 120 },
  'client-b': { x: 108, y: 0 },
  sw: { x: 108, y: 120 },
  resolver: { x: 108, y: 240 },
  router: { x: 216, y: 120 },
  root: { x: 216, y: 0 },
  com: { x: 324, y: 120 },
  example: { x: 216, y: 240 },
};

export default function DnsResolutionDemo() {
  const phone = usePhoneTopology(TOPOLOGY, PHONE_POSITIONS);
  return (
    <DemoShell
      title="DNS Resolution and Caching"
      desc="From the root to the authoritative server, then from the cache"
    >
      <NetlabProvider key={phone.layout} topology={phone.topology}>
        {/* The main-thread engine: the steps are read from its packet capture. */}
        <SimulationProvider useMainThread>
          <DnsLesson />
        </SimulationProvider>
      </NetlabProvider>
    </DemoShell>
  );
}
