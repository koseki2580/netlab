import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useLocation } from 'react-router-dom';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { useNetlabContext } from '../../src/components/NetlabContext';
import { NetlabProvider } from '../../src/components/NetlabProvider';
import { I18nProvider } from '../../src/i18n/I18nProvider';
import { en } from '../../src/i18n/locales/en';
import { ja } from '../../src/i18n/locales/ja';
import { buildUdpPacket } from '../../src/layers/l4-transport/udpPacketBuilder';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import { useOptionalProgress } from '../../src/progress';
import { isInSubnet } from '../../src/utils/cidr';
import { useViewport } from '../../src/utils/useViewport';
import DemoShell from '../DemoShell';
import {
  CARD,
  CourseCaption,
  CourseLocaleToggle,
  CourseRouteTable,
  Emphasis,
  StepResult,
  type CourseRouteRow,
  type ResultTone,
} from './CourseParts';
import { diagramCss, labelOf, localizedTopology } from './courseDiagram';
import { COURSE_STEPS, courseProgressId, type CourseLocale, type CourseStep } from './courseSteps';
import { usePacketTravel } from './usePacketTravel';
import { CourseMacTable } from './CourseMacTable';
import { predictionAnswer } from './coursePredict';
import { readLearningLocale } from '../learning/learningLocale';
import { examLevelFromSearch } from './examAttempt';
import { lessonChoice, predictionMark } from '../components/lessonStyles';
import { packetEnd, packetLeg } from '../../src/types/simulation';

const PROGRESS_KEY = 'netlab-course-step';
const LOCALE_KEY = 'netlab-locale';

interface CourseUiCopy {
  readonly shellTitle: string;
  readonly shellDesc: string;
  readonly step: string;
  readonly of: string;
  readonly send: string;
  readonly sending: string;
  readonly again: string;
  readonly next: string;
  readonly finish: string;
  readonly back: string;
  readonly finishTitle: string;
  readonly finishBody: string;
  readonly toExam: string;
  readonly toExercises: string;
  readonly toGallery: string;
  readonly restart: string;
  readonly skipPredict: string;
  readonly whichWay: string;
  readonly whichRow: string;
  readonly predictFirst: string;
  readonly asPredicted: string;
  readonly notPredicted: string;
}

const UI_COPY: Record<CourseLocale, CourseUiCopy> = {
  en: {
    shellTitle: 'Getting started',
    shellDesc: 'Six small networks, in order, one thing to do in each',
    step: 'Step',
    of: 'of',
    send: 'Send a packet',
    sending: 'Sending…',
    again: 'Send again',
    next: 'Next step',
    finish: 'Finish the course',
    back: '← Previous step',
    finishTitle: 'That is the whole idea',
    finishBody:
      'You have seen a wire, a switch, why one network cannot reach another, and the router that joins them. Every lesson in the gallery is one of these ideas taken further.',
    toExam: 'On to the stage 1 test →',
    toExercises: 'Try hands-on exercises',
    toGallery: 'Open the gallery',
    restart: 'Start over',
    skipPredict: 'Skip, just send',
    whichWay: 'Which way to send',
    whichRow: 'Which row will the router use?',
    predictFirst: 'Predict first',
    asPredicted: 'As you predicted.',
    notPredicted: 'Not what you predicted.',
  },
  ja: {
    shellTitle: '入門コース',
    shellDesc: '小さなネットワークを6つ、順番に。各ステップでやることは1つだけです',
    step: 'ステップ',
    of: '/',
    send: 'パケットを送る',
    sending: '送信中…',
    again: 'もう一度送る',
    next: '次のステップへ',
    finish: 'コースを終える',
    back: '← 前のステップ',
    finishTitle: '仕組みはこれで一通りです',
    finishBody:
      'ケーブル1本、スイッチ、ネットワークが違うと届かないこと、そしてそれをつなぐルータを見てきました。ギャラリーのレッスンは、どれもこの続きです。',
    toExam: 'Level 1 のテストへ →',
    toExercises: '実習問題をやってみる',
    toGallery: 'ギャラリーを開く',
    restart: 'もう一度はじめから',
    skipPredict: '予想せずに送る',
    whichWay: '送る向き',
    whichRow: 'ルータはどの行を使うでしょう？',
    predictFirst: '先に予想を選んでください',
    asPredicted: '予想どおりです。',
    notPredicted: '予想とちがいました。',
  },
};

/**
 * The mark the diagram puts where a packet ends. On step 4 PC-A itself sends
 * nothing: nobody on its network answers for 192.168.1.11 and there is no way
 * out. The library says that in terms of VLANs and ARP, which step 4 has not
 * met, so the mark says it as PC-A's own decision, like the text beside it
 * (REQ-460).
 */
export const COURSE_MARK_WORDS = {
  en: {
    'simulation.packetStory.dropReason.arp-no-reply':
      '192.168.1.11 is not on my network (10.0.0), and nothing here leads out of it: not sent',
  },
  ja: {
    'simulation.packetStory.dropReason.arp-no-reply':
      '192.168.1.11 は自分のネットワーク（10.0.0）の外で、外へ出る道もないので送りません',
  },
} as const;

const COURSE_CATALOG = {
  en: { ...en, ...COURSE_MARK_WORDS.en },
  ja: { ...ja, ...COURSE_MARK_WORDS.ja },
};

/** Stores the learner's language where the gallery and the lessons read it (REQ-585). */
function storeLocale(locale: CourseLocale): void {
  try {
    window.localStorage.setItem(LOCALE_KEY, locale);
  } catch {
    /* without storage the choice holds for this visit */
  }
}

function readStoredStep(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = Number(window.localStorage.getItem(PROGRESS_KEY));
    return Number.isInteger(raw) && raw >= 0 && raw < COURSE_STEPS.length ? raw : 0;
  } catch {
    return 0;
  }
}

const BUTTON: CSSProperties = {
  padding: '10px 16px',
  borderRadius: 8,
  border: '1px solid transparent',
  background: 'var(--netlab-accent-blue)',
  color: '#f8fafc',
  cursor: 'pointer',
  fontFamily: 'monospace',
  fontSize: 13,
  fontWeight: 700,
  position: 'relative',
};

/**
 * Room kept free at the top of the canvas for a bubble over a device of the top
 * row. The canvas frames the drawing clear of anything marked
 * `data-canvas-overlay`, so a bubble stays inside the canvas instead of rising
 * over the line above it (REQ-589).
 */
const BUBBLE_HEADROOM = 40;

/**
 * The share of a phone's height the diagram keeps. At 38% the addresses of a
 * five-device step were drawn about 6 px tall (REQ-589).
 */
const NARROW_DIAGRAM_SHARE = '44%';

/** A row of prediction or direction choices. */
const CHOICES: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, flexShrink: 0 };

/**
 * The send button before a prediction: outlined and neutral rather than faded,
 * so "Predict first" still reads at 4.5:1 in both themes.
 */
const SEND_WAITING: CSSProperties = {
  background: 'var(--netlab-bg-elevated)',
  color: 'var(--netlab-text-secondary)',
  border: '1px solid var(--netlab-border-strong)',
  cursor: 'not-allowed',
};

/** Height the "next" bar keeps at the bottom of the panel, which a result must clear. */
const NEXT_BAR = 72;

/**
 * Brings the result into view inside the panel, and only inside it. The page
 * itself is never scrolled: `scrollIntoView` moved every scrollable ancestor,
 * which on a phone pushed the diagram off the screen while the packet was
 * still crossing it.
 */
function revealInPanel(panel: HTMLElement, target: HTMLElement): void {
  const panelBox = panel.getBoundingClientRect();
  const box = target.getBoundingClientRect();
  const room = panelBox.height - NEXT_BAR;
  const top = box.top - panelBox.top;
  // A result that fits is shown whole; one that does not is shown from its top,
  // because its first line is the one that has to be read.
  const delta = box.height + 12 <= room ? top + box.height + 12 - room : top - 12;
  if (delta <= 0) return;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  panel.scrollTo?.({ top: panel.scrollTop + delta, behavior: reduced ? 'auto' : 'smooth' });
}

/** The router's table as the course shows it, with the row the last packet used. */
function useRouteRows(step: CourseStep, usedDestination: string | null): CourseRouteRow[] {
  const { routeTable } = useNetlabContext();
  return useMemo(() => {
    const router = step.topology.nodes.find((node) => node.data.role === 'router');
    if (!router) return [];
    return (routeTable.get(router.id) ?? []).map((route) => ({
      destination: route.destination,
      nextHop: route.nextHop,
      side:
        router.data.interfaces?.find((face) => isInSubnet(face.ipAddress, route.destination))
          ?.ipAddress ?? null,
      adminDistance: route.adminDistance ?? 0,
      used: route.destination === usedDestination,
    }));
  }, [routeTable, step, usedDestination]);
}

/**
 * One step: its network, the one thing to press, and what pressing it showed.
 * The diagram and the panel are one component because they tell one story —
 * the panel waits for the packet on the diagram to come to rest before it says
 * how it went.
 */
function StepStage({
  step,
  index,
  locale,
  isNarrow,
  onArrived,
  onAdvance,
  onBack,
  onLocale,
}: {
  step: CourseStep;
  index: number;
  locale: CourseLocale;
  isNarrow: boolean;
  onArrived: () => void;
  onAdvance: () => void;
  onBack: () => void;
  onLocale: (locale: CourseLocale) => void;
}) {
  const { sendPacket, state } = useSimulation();
  const ui = UI_COPY[locale];
  const body = step.copy[locale];
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  // Opened from a test, whose explanations may point into it: open from the start.
  const fromExam = examLevelFromSearch(useLocation().search) !== undefined;
  const [moreOpen, setMoreOpen] = useState(fromExam);
  const diagramRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const outcomeRef = useRef<HTMLDivElement | null>(null);
  const sendRef = useRef<HTMLButtonElement | null>(null);
  // On a phone the choices push the send button below the panel's fold: once
  // one is made, the button it unlocks is brought into view, inside the panel.
  const revealSend = () =>
    requestAnimationFrame(() => {
      if (panelRef.current && sendRef.current) revealInPanel(panelRef.current, sendRef.current);
    });

  // A step that offers two ways to send asks, before each send, which row of
  // the routing table the router will use (REQ-461).
  const ways = useMemo(() => step.sends ?? [{ from: step.from, to: step.to }], [step]);
  const predicts = ways.length > 1;
  const [wayIndex, setWayIndex] = useState(0);
  const way = ways[wayIndex] ?? ways[0]!;
  const [guess, setGuess] = useState<string | null>(null);
  const [sentWay, setSentWay] = useState<number | null>(null);
  const chooseWay = (choice: number) => {
    setWayIndex(choice);
    setGuess(null);
  };
  // Steps 3 and 4 ask what will happen before the one send (REQ-586): a choice,
  // or `skip` for a learner who would rather just send.
  const predict = step.predict;
  const [pick, setPick] = useState<string | null>(null);

  const send = useCallback(async () => {
    const source = step.topology.nodes.find((node) => node.id === way.from);
    const destination = step.topology.nodes.find((node) => node.id === way.to);
    if (!source?.data.ip || !destination?.data.ip) return;
    setSending(true);
    setSentWay(wayIndex);
    await sendPacket(
      buildUdpPacket({
        srcNodeId: way.from,
        dstNodeId: way.to,
        srcIp: source.data.ip,
        dstIp: destination.data.ip,
        srcPort: 40000,
        dstPort: 7,
        payload: { layer: 'raw', data: 'course' },
      }),
    );
    setSending(false);
    setSent(true);
  }, [sendPacket, step, way, wayIndex]);

  const lastTrace = state.traces[state.traces.length - 1];
  // Where the packet itself ended, not the ICMP sent back about a drop.
  const lastHop = lastTrace ? packetEnd(lastTrace) : undefined;
  const arrived = lastHop?.event === 'deliver';
  const devices = useMemo(
    () => new Set(lastTrace ? packetLeg(lastTrace).map((hop) => hop.nodeId) : []).size,
    [lastTrace],
  );

  // The packet is drawn crossing the diagram after the simulation has already
  // worked out how it ends. The result is what the learner reads, so it waits
  // for the packet they are watching.
  const run = sent && lastTrace && lastHop ? `${state.traces.length}:${lastTrace.packetId}` : null;
  const phase = usePacketTravel(diagramRef, run, Math.max(1, devices - 1));

  // Once a result has been shown it stays while the packet is sent again. The
  // step is finished the moment the first packet comes to rest, whichever way
  // it went: a packet that failed as the step predicted has taught what it
  // came to teach, so "next" unlocks either way.
  const [finished, setFinished] = useState(false);
  useEffect(() => {
    if (phase === 'arrived') setFinished(true);
  }, [phase]);
  useEffect(() => {
    if (finished) onArrived();
  }, [finished, onArrived]);

  // The explanation under the result is the lesson, and on a phone it starts
  // below the fold. Bring it into view once it exists, inside the panel only.
  useEffect(() => {
    if (!finished || !panelRef.current || !outcomeRef.current) return;
    revealInPanel(panelRef.current, outcomeRef.current);
  }, [finished]);

  // "A little more" opens under the result, below the next bar on a phone:
  // bring what it opened into view, inside the panel only.
  useEffect(() => {
    if (!moreOpen || !panelRef.current) return;
    const opened = panelRef.current.querySelector<HTMLElement>('#course-more');
    if (opened) revealInPanel(panelRef.current, opened);
  }, [moreOpen]);

  const tone: ResultTone =
    step.expect !== (arrived ? 'deliver' : 'drop')
      ? 'unexpected'
      : arrived
        ? 'success'
        : 'planned-failure';
  // The row lights for the way last sent, and only while that way is chosen:
  // on the other way it is the learner's to predict again.
  const revealed = phase === 'arrived' && (!predicts || sentWay === wayIndex);
  // While a packet is on its way the choices hold still: it answers the one made.
  const moving = sending || phase === 'travelling';
  // The prediction is about the first send, and is judged by it.
  const firstTrace = state.traces[0];
  const predictAnswer = useMemo(
    () => (firstTrace ? predictionAnswer(step, firstTrace) : null),
    [firstTrace, step],
  );
  const waitingForPick = predict !== undefined && pick === null && !sent;
  const holdSend = (predicts && guess === null) || waitingForPick;
  // A later send that asked nothing went differently from the first: say so first (REQ-588).
  const again =
    body.again !== undefined &&
    state.traces.length > 1 &&
    phase === 'arrived' &&
    lastTrace !== undefined &&
    !lastTrace.hops.some((hop) => hop.event === 'arp-request');
  const usedDestination = revealed
    ? (lastTrace?.hops.find((hop) => hop.routingDecision?.winner)?.routingDecision?.winner
        ?.destination ?? null)
    : null;
  const routeRows = useRouteRows(step, usedDestination);
  const isLast = index + 1 >= COURSE_STEPS.length;
  // `/24` is drawn after each address once the text that explains it is open.
  const showPrefix = moreOpen && body.more.some((line) => line.includes('/24'));

  return (
    <>
      {/* The panel is a column beside the diagram rather than a sheet on top
          of it. Overlaid, it covered the machine the learner was sending to,
          which is the one thing they need to see. */}
      <div
        ref={diagramRef}
        data-testid="course-diagram"
        data-course-diagram=""
        data-prefix={showPrefix ? '' : undefined}
        style={{
          position: 'relative',
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          // On a narrow screen, a fixed share of it that never scrolls:
          // whatever the panel below does, the network stays where it was.
          ...(isNarrow
            ? { flex: `0 0 ${NARROW_DIAGRAM_SHARE}`, minHeight: 220 }
            : { flex: 1, minHeight: 0 }),
        }}
      >
        <style>{diagramCss(step)}</style>
        {/* On a phone the zoom buttons lay over the address of the machine the
            text points at, and this diagram is already fitted to its box. */}
        {isNarrow ? (
          <style>
            {'[data-course-diagram] [data-testid="maxgraph-controls"]{display:none !important}'}
          </style>
        ) : null}
        <CourseCaption
          phase={phase}
          delivered={arrived}
          from={labelOf(step, way.from, locale)}
          to={labelOf(step, way.to, locale)}
          at={labelOf(step, lastHop?.nodeId ?? way.to, locale)}
          locale={locale}
        />
        <div data-testid="course-canvas" style={{ flex: 1, position: 'relative', minHeight: 0 }}>
          <div
            aria-hidden="true"
            data-canvas-overlay=""
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: BUBBLE_HEADROOM,
              pointerEvents: 'none',
            }}
          />
          <NetlabCanvas showNeighborLookups />
        </div>
        {step.macTable ? (
          <CourseMacTable
            step={step}
            traces={state.traces}
            diagram={diagramRef}
            phase={phase}
            locale={locale}
            narrow={isNarrow}
          />
        ) : null}
      </div>
      <aside
        ref={panelRef}
        data-testid="course-panel"
        style={{
          width: isNarrow ? '100%' : 380,
          flex: isNarrow ? '1 1 0' : '0 0 auto',
          minHeight: 0,
          padding: isNarrow ? '14px 16px 0' : '20px 20px 0',
          display: 'flex',
          flexDirection: 'column',
          gap: isNarrow ? 12 : 14,
          overflowY: 'auto',
          background: 'var(--netlab-bg-primary)',
          borderTop: isNarrow ? '1px solid var(--netlab-border-subtle)' : 'none',
          borderLeft: isNarrow ? 'none' : '1px solid var(--netlab-border-subtle)',
        }}
      >
        <div
          data-testid="course-progress"
          style={{
            color: 'var(--netlab-text-secondary)',
            fontFamily: 'monospace',
            fontSize: 12,
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          <span>
            {ui.step} {index + 1} {ui.of} {COURSE_STEPS.length}
          </span>
          {index > 0 ? (
            <button
              type="button"
              data-testid="course-back"
              onClick={onBack}
              style={{
                background: 'none',
                border: '1px solid var(--netlab-border)',
                borderRadius: 6,
                padding: '2px 8px',
                color: 'var(--netlab-text-secondary)',
                cursor: 'pointer',
                fontFamily: 'monospace',
                fontSize: 12,
              }}
            >
              {ui.back}
            </button>
          ) : null}
          <CourseLocaleToggle locale={locale} onChange={onLocale} />
        </div>
        <h2 data-testid="course-title" style={{ margin: 0, fontSize: 20 }}>
          {body.title}
        </h2>
        <p
          data-testid="course-goal"
          style={{ margin: 0, lineHeight: 1.8, color: 'var(--netlab-text-secondary)' }}
        >
          {body.goal}
        </p>
        <p
          data-testid="course-task"
          style={{ ...CARD, margin: 0, lineHeight: 1.8, ...(isNarrow ? { padding: 12 } : {}) }}
        >
          <Emphasis text={body.task} />
        </p>
        {/* In the panel, in normal flow: floated over the diagram it covered
            four of the five devices on a phone. */}
        {predicts ? (
          <div role="radiogroup" aria-label={ui.whichWay} style={CHOICES}>
            {ways.map((choice, choiceIndex) => (
              <button
                key={`${choice.from}-${choice.to}`}
                type="button"
                data-testid={`course-way-${choice.from}-${choice.to}`}
                role="radio"
                aria-checked={choiceIndex === wayIndex}
                disabled={moving}
                onClick={() => chooseWay(choiceIndex)}
                style={lessonChoice(choiceIndex === wayIndex)}
              >
                {labelOf(step, choice.from, locale)} → {labelOf(step, choice.to, locale)}
              </button>
            ))}
          </div>
        ) : null}
        {step.id === 'how-it-decides' && routeRows.length > 0 ? (
          <CourseRouteTable rows={routeRows} locale={locale} detailed={moreOpen} />
        ) : null}
        {predicts && routeRows.length > 0 ? (
          <div role="radiogroup" aria-labelledby="course-which-row" style={CHOICES}>
            <p id="course-which-row" style={{ margin: 0, width: '100%', fontWeight: 700 }}>
              {ui.whichRow}
            </p>
            {routeRows.map((row) => (
              <button
                key={row.destination}
                type="button"
                data-testid={`course-guess-${row.destination}`}
                role="radio"
                aria-checked={guess === row.destination}
                disabled={revealed || moving}
                onClick={() => {
                  setGuess(row.destination);
                  revealSend();
                }}
                style={lessonChoice(guess === row.destination)}
              >
                {predictionMark(row.destination, guess, usedDestination ?? undefined, revealed)}
                {row.destination}
              </button>
            ))}
          </div>
        ) : null}
        {predict ? (
          <div role="radiogroup" aria-labelledby="course-predict-question" style={CHOICES}>
            <p
              id="course-predict-question"
              data-testid="course-predict-question"
              style={{ margin: 0, width: '100%', fontWeight: 700 }}
            >
              {predict.question[locale]}
            </p>
            {predict.choices.map((choice) => (
              <button
                key={choice.id}
                type="button"
                data-testid={`course-predict-${choice.id}`}
                role="radio"
                aria-checked={pick === choice.id}
                disabled={sent || moving}
                onClick={() => {
                  setPick(choice.id);
                  revealSend();
                }}
                style={lessonChoice(pick === choice.id)}
              >
                {predictionMark(choice.id, pick, predictAnswer ?? undefined, finished)}
                {choice.label[locale]}
              </button>
            ))}
          </div>
        ) : null}
        <button
          ref={sendRef}
          type="button"
          data-testid="course-send"
          disabled={holdSend}
          onClick={() => void send()}
          style={{
            ...BUTTON,
            flexShrink: 0,
            ...(holdSend ? SEND_WAITING : {}),
          }}
        >
          {holdSend
            ? ui.predictFirst
            : sending || phase === 'travelling'
              ? ui.sending
              : sent
                ? ui.again
                : ui.send}
        </button>
        {waitingForPick ? (
          <button
            type="button"
            data-testid="course-predict-skip"
            onClick={() => {
              setPick('skip');
              void send();
            }}
            style={{
              alignSelf: 'flex-start',
              minHeight: 32,
              padding: '4px 10px',
              background: 'none',
              border: '1px solid var(--netlab-border)',
              borderRadius: 6,
              color: 'var(--netlab-text-secondary)',
              cursor: 'pointer',
              fontFamily: 'monospace',
              fontSize: 12,
            }}
          >
            {ui.skipPredict}
          </button>
        ) : null}
        {finished && lastHop ? (
          <div ref={outcomeRef} style={{ flexShrink: 0 }}>
            {/* The table the result speaks of has scrolled above the fold by
                now on a phone, so the row it used is named here as well. */}
            {step.id === 'how-it-decides' && usedDestination ? (
              <p
                data-testid="course-used-row"
                style={{ margin: '0 0 8px', fontWeight: 700, color: 'var(--netlab-accent-green)' }}
              >
                {locale === 'ja'
                  ? `● 経路表で使われた行：宛先 ${usedDestination}`
                  : `● Row of the route table that was used: destination ${usedDestination}`}
              </p>
            ) : null}
            {predicts && revealed && usedDestination && guess ? (
              <p
                data-testid="course-prediction-verdict"
                data-right={String(guess === usedDestination)}
                role="status"
                style={{ margin: '0 0 8px', fontWeight: 700 }}
              >
                {guess === usedDestination ? ui.asPredicted : ui.notPredicted}
              </p>
            ) : null}
            {predict && pick !== null && pick !== 'skip' && predictAnswer !== null ? (
              <p
                data-testid="course-prediction-verdict"
                data-right={String(pick === predictAnswer)}
                role="status"
                style={{ margin: '0 0 8px', fontWeight: 700 }}
              >
                {pick === predictAnswer ? ui.asPredicted : ui.notPredicted}
              </p>
            ) : null}
            {again ? (
              <p
                data-testid="course-again"
                role="status"
                style={{
                  ...CARD,
                  margin: '0 0 8px',
                  lineHeight: 1.7,
                  fontWeight: 700,
                  borderColor: 'var(--netlab-accent-cyan)',
                }}
              >
                {body.again}
              </p>
            ) : null}
            <StepResult
              copy={body}
              locale={locale}
              arrived={arrived}
              tone={tone}
              moreOpen={moreOpen}
              onToggleMore={() => setMoreOpen((open) => !open)}
            />
          </div>
        ) : null}
        {/* Kept at the bottom of the panel, above the navigation bar, so going
            on never needs a swipe; a long result scrolls under it. */}
        <div
          style={{
            position: 'sticky',
            bottom: 0,
            marginTop: 'auto',
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            padding: finished ? '10px 0 14px' : '0 0 14px',
            background: 'var(--netlab-bg-primary)',
          }}
        >
          {finished ? (
            <button
              type="button"
              data-testid="course-next"
              data-last={isLast ? 'yes' : 'no'}
              onClick={onAdvance}
              // The page colour reads on the theme's green in both themes; a fixed
              // dark green was 2.4:1 on the light theme's darker green.
              style={{
                ...BUTTON,
                background: 'var(--netlab-accent-green)',
                color: 'var(--netlab-bg-primary)',
              }}
            >
              {isLast ? ui.finish : ui.next}
            </button>
          ) : null}
        </div>
      </aside>
    </>
  );
}

export default function CoursePage() {
  // Below the shell's own breakpoint the panel goes under the diagram rather
  // than beside it: a fixed 380px side column leaves a phone barely a hundred
  // pixels of network to look at.
  const { isNarrow } = useViewport();
  const [locale, setLocale] = useState<CourseLocale>(readLearningLocale);
  const [index, setIndex] = useState<number>(readStoredStep);
  const [finished, setFinished] = useState(false);
  const ui = UI_COPY[locale];
  const step = COURSE_STEPS[index];

  // A stored language, else the browser's, as in the gallery; another tab's
  // choice is followed too (REQ-585).
  useEffect(() => {
    const sync = () => setLocale(readLearningLocale());
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(PROGRESS_KEY, String(index));
    } catch {
      /* a course that cannot remember where it was is still usable */
    }
  }, [index]);

  // A step whose packet has come to rest is a finished step, and it is recorded
  // as such, so the gallery's progress counts the course like any lesson.
  const { recordCompletion } = useOptionalProgress();
  const stepId = step?.id;
  const stepTitle = step?.copy.en.title;
  const record = useCallback(() => {
    if (stepId) {
      recordCompletion({
        kind: 'tutorial',
        id: courseProgressId(stepId),
        ...(stepTitle ? { label: stepTitle } : {}),
      });
    }
  }, [recordCompletion, stepId, stepTitle]);

  const advance = useCallback(() => {
    if (index + 1 >= COURSE_STEPS.length) {
      setFinished(true);
      return;
    }
    setIndex(index + 1);
  }, [index]);

  // A learner who pressed on past a result could not read it again: the course
  // only went forward, and a reload resumed at the furthest step.
  const goBack = useCallback(() => {
    if (index === 0) return;
    setIndex(index - 1);
  }, [index]);

  const chooseLocale = useCallback((next: CourseLocale) => {
    storeLocale(next);
    setLocale(next);
  }, []);

  const restart = useCallback(() => {
    setFinished(false);
    setIndex(0);
  }, []);

  // The boxes are named in the learner's language, like the text beside them,
  // and stand closer together where the screen is narrow.
  const topology = useMemo(
    () => (step ? localizedTopology(step, locale, isNarrow) : null),
    [isNarrow, locale, step],
  );

  if (finished || !step || !topology) {
    return (
      // The shell reads the language when it mounts, so a new language mounts it again.
      <DemoShell key={locale} title={ui.shellTitle} desc={ui.shellDesc}>
        <div style={{ padding: isNarrow ? 16 : 32, maxWidth: 640 }}>
          <div data-testid="course-finished" style={CARD}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <h2 style={{ margin: 0, fontSize: 20 }}>{ui.finishTitle}</h2>
              <CourseLocaleToggle locale={locale} onChange={chooseLocale} />
            </div>
            <p style={{ lineHeight: 1.8 }}>{ui.finishBody}</p>
            <div
              data-testid="course-finish-actions"
              style={{
                display: 'flex',
                gap: 8,
                // Three buttons in one row wrapped their text to three lines on
                // a phone; stacked, each is one line and a full-width target.
                flexDirection: isNarrow ? 'column' : 'row',
                textAlign: 'center',
              }}
            >
              {/* The course is stage 1 of the path; its last button opens the stage 1
                  test, named as such (REQ-198). */}
              <a
                href="#/course/exam/1"
                data-testid="course-to-exam"
                style={{ ...BUTTON, textDecoration: 'none', display: 'inline-block' }}
              >
                {ui.toExam}
              </a>
              <a
                href="#/exercises"
                data-testid="course-to-exercises"
                style={{
                  ...BUTTON,
                  textDecoration: 'none',
                  display: 'inline-block',
                  background: 'var(--netlab-bg-surface)',
                  color: 'var(--netlab-text-primary)',
                }}
              >
                {ui.toExercises}
              </a>
              <a
                href="#/"
                data-testid="course-to-gallery"
                style={{
                  ...BUTTON,
                  textDecoration: 'none',
                  display: 'inline-block',
                  background: 'var(--netlab-bg-surface)',
                  color: 'var(--netlab-text-primary)',
                }}
              >
                {ui.toGallery}
              </a>
              <button
                type="button"
                data-testid="course-restart"
                onClick={restart}
                // The button text is near-white for the blue buttons; on the
                // surface it is the theme's text, or it vanishes in light.
                style={{
                  ...BUTTON,
                  background: 'var(--netlab-bg-surface)',
                  color: 'var(--netlab-text-primary)',
                }}
              >
                {ui.restart}
              </button>
            </div>
          </div>
        </div>
      </DemoShell>
    );
  }

  return (
    <DemoShell key={locale} title={ui.shellTitle} desc={ui.shellDesc}>
      <div
        style={{
          display: 'flex',
          flexDirection: isNarrow ? 'column' : 'row',
          height: '100%',
          // Nothing here scrolls as a whole: on a narrow screen the diagram
          // keeps its place and only the panel under it scrolls.
          overflow: 'hidden',
        }}
      >
        {/* A step is its own network, so remounting on `key` is the point:
            nothing from the previous step's run carries over. */}
        <NetlabProvider
          key={`${step.id}:${locale}:${isNarrow ? 'narrow' : 'wide'}`}
          topology={topology}
        >
          <I18nProvider locale={locale} catalog={COURSE_CATALOG[locale]}>
            <SimulationProvider>
              <StepStage
                step={step}
                index={index}
                locale={locale}
                isNarrow={isNarrow}
                onArrived={record}
                onAdvance={advance}
                onBack={goBack}
                onLocale={chooseLocale}
              />
            </SimulationProvider>
          </I18nProvider>
        </NetlabProvider>
      </div>
    </DemoShell>
  );
}
