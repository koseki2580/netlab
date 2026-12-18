import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useGalleryLocale, useT } from '../../localeContext';
import { judgePacketExercise } from '../../packet-lab/judge';
import type {
  FieldId,
  PacketExercise,
  PacketGrade,
  PacketGoalResult,
} from '../../packet-lab/model';
import type { AttemptStore } from '../store/attemptStore';
import { attemptOrder } from '../ui/attemptOrder';
import { ExerciseDiagram, REPLAY_STEP_MS, type DiagramReplay } from '../ui/ExerciseDiagram';
import { countedSentence, LessonLinks, type Counted } from '../ui/ExerciseParts';
import { CARD, MUTED, PRIMARY, SECONDARY } from '../ui/styles';
import {
  answerFor,
  changedCount,
  draftFields,
  draftRows,
  initialDraft,
  missingParts,
  referenceDraft,
  type Draft,
} from './answers';
import { diagramFacts, needsMacs } from './diagramFacts';
import { packetPaths } from './hops';
import { FragmentTable, PacketLayers, Questions } from './PacketForm';
import { answeredByPicks, packetMeta } from './packetSource';

const LAYOUT_CSS = `
.packet-page { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); height: 100%; }
.packet-diagram { position: relative; min-height: 320px; }
.packet-panel { overflow: auto; padding: 16px; display: grid; gap: 14px; align-content: start; }
@media (max-width: 900px) {
  .packet-page { display: block; height: auto; }
  .packet-diagram { height: 440px; }
}`;

/**
 * Why Check did not judge: nothing entered yet, a box that does not hold a
 * value, or an answer given in part (a box left empty, a question not answered).
 */
type Refused = 'nothing' | 'draft' | 'unfinished';

/**
 * One packet exercise: the task, the diagram with what it needs said beside
 * it, the packet (or the fragment table, or the questions) to fill in, Check,
 * and what the judge found, goal by goal and part by part, with the replay.
 */
export function PacketRunner({
  exercise,
  store,
  onNext,
}: {
  exercise: PacketExercise;
  store: AttemptStore;
  onNext: () => void;
}) {
  const t = useT();
  const locale = useGalleryLocale();
  const [draft, setDraft] = useState<Draft>(() => initialDraft(exercise));
  const [grade, setGrade] = useState<PacketGrade | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<Refused | null>(null);
  const [shownDrafts, setShownDrafts] = useState(false);
  const [hintTier, setHintTier] = useState<0 | 1 | 2 | 3>(0);
  const [asking, setAsking] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [failedChecks, setFailedChecks] = useState(0);
  /** Checks that were judged; a skip before the first one counts as not solved. */
  const [judged, setJudged] = useState(0);
  const [briefOpen, setBriefOpen] = useState(false);
  const [replay, setReplay] = useState<DiagramReplay | null>(null);
  const attemptId = useRef<string | null>(null);
  const [slot, setSlot] = useState(0);
  const resultRef = useRef<HTMLElement>(null);
  const diagramRef = useRef<HTMLDivElement>(null);
  const toResult = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(toResult.current), []);

  useEffect(() => {
    const id = store.open(packetMeta(exercise, locale), 'practice');
    attemptId.current = id;
    setSlot(
      attemptOrder(
        store.getState().attempts.map((entry) => entry.id),
        id,
      ).slot,
    );
    // One attempt per visit; the locale of its opening is the one recorded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercise.id, store]);

  const facts = useMemo(() => diagramFacts(exercise), [exercise]);
  const showFrame = needsMacs(exercise);
  const fieldDrafts = useMemo(() => {
    if (exercise.kind === 'build-packet') return draftFields(exercise.fields, draft.values);
    if (exercise.kind === 'read-packet' && exercise.fix)
      return draftFields(exercise.fix.fields, draft.values);
    return [];
  }, [exercise, draft.values]);
  const rowDrafts = useMemo(() => draftRows(exercise, draft.rows), [exercise, draft.rows]);
  const missing = useMemo(() => missingParts(exercise, draft), [exercise, draft]);
  const passed = grade?.passed === true && !stale;
  // As on the device exercises: how this pass is recorded (`model/closedSet.ts`).
  const checksToCount = answeredByPicks(exercise) ? 1 : 2;
  const counted: Counted = revealed
    ? 'not-counted'
    : hintTier > 0
      ? 'helped'
      : failedChecks >= checksToCount
        ? 'tries'
        : 'solved';
  const settled = passed || revealed;
  // With the answer come all the steps to it.
  const shownTier = revealed ? 3 : hintTier;

  const change = (next: Draft) => {
    setDraft(next);
    setRefused(null);
    if (grade) setStale(true);
  };
  const onEnter = (id: FieldId, value: string | boolean) =>
    change({ ...draft, values: { ...draft.values, [id]: value } });

  const check = async () => {
    const nothing =
      exercise.kind === 'fragment' ? draft.rows.length === 0 : changedCount(exercise, draft) === 0;
    if (nothing) {
      setRefused('nothing');
      return;
    }
    if (fieldDrafts.length > 0 || rowDrafts.length > 0) {
      setShownDrafts(true);
      setRefused('draft');
      return;
    }
    if (missing.fields.length > 0 || missing.questions.length > 0) {
      setShownDrafts(true);
      setRefused('unfinished');
      return;
    }
    setBusy(true);
    setRefused(null);
    const result = await judgePacketExercise(exercise, answerFor(exercise, draft));
    setGrade(result);
    setStale(false);
    if (!result.passed) setFailedChecks((count) => count + 1);
    setJudged((count) => count + 1);
    setBusy(false);
    if (attemptId.current) {
      store.recordCheck(attemptId.current, {
        passed: result.passed,
        failedCheckIds: result.results
          .filter((entry) => !entry.passed)
          .map((entry) => entry.goalId),
        changedSettings: changedCount(exercise, draft),
      });
    }
    playRun(result);
  };

  /** Plays what the simulator did on the diagram, and brings the result into view. */
  const playRun = (result: PacketGrade) => {
    if (result.trace)
      setReplay((before) => ({ trace: result.trace!, run: (before?.run ?? 0) + 1 }));
    // On a phone the diagram is above the result: focusing the result scrolled
    // it away while the packet crossed it. Keep it in view for the replay, then
    // bring the result into view.
    const stacked = window.matchMedia?.('(max-width: 900px)').matches ?? false;
    requestAnimationFrame(() => {
      if (!stacked) {
        resultRef.current?.focus();
        return;
      }
      diagramRef.current?.scrollIntoView({ block: 'start' });
      resultRef.current?.focus({ preventScroll: true });
      const steps = result.trace?.hops.length ?? 0;
      window.clearTimeout(toResult.current);
      toResult.current = window.setTimeout(
        () => resultRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }),
        steps * REPLAY_STEP_MS + 300,
      );
    });
  };

  // The answer is run like any other: filled in alone, it stood under the last
  // miss's "not met" and said nothing of why it is right (REQ-671).
  const reveal = async () => {
    if (attemptId.current) store.recordReveal(attemptId.current);
    const answer = referenceDraft(exercise);
    setAsking(false);
    setRevealed(true);
    setDraft(answer);
    setRefused(null);
    setGrade(null);
    const result = await judgePacketExercise(exercise, answerFor(exercise, answer));
    setGrade(result);
    setStale(false);
    playRun(result);
  };

  // As on the device exercises: leaving before any Check is counted as not
  // solved, and the button says so; after a Check the exercise was judged.
  const skip = () => {
    if (judged === 0 && attemptId.current) store.recordSkip(attemptId.current);
    onNext();
  };

  const hint = () => {
    const tier = Math.min(3, hintTier + 1) as 1 | 2 | 3;
    setHintTier(tier);
    if (attemptId.current) store.recordHint(attemptId.current, tier);
  };

  const paths = grade ? packetPaths(exercise, grade) : [];
  const labelOf = (id: string) => exercise.nodeLabels[id]?.[locale] ?? id;

  const goalLabel = (entry: PacketGoalResult): string => {
    if (exercise.kind === 'build-packet') {
      return exercise.goals.find((goal) => goal.id === entry.goalId)?.label[locale] ?? entry.goalId;
    }
    if (exercise.kind === 'fragment') {
      return exercise.goals.find((goal) => goal.id === entry.goalId)?.label[locale] ?? entry.goalId;
    }
    const question = exercise.questions.find((q) => q.id === entry.goalId);
    if (question) return question.prompt[locale];
    return (
      exercise.fix?.goals.find((goal) => goal.id === entry.goalId)?.label[locale] ?? entry.goalId
    );
  };
  const isQuestion = (entry: PacketGoalResult) =>
    exercise.kind === 'read-packet' && exercise.questions.some((q) => q.id === entry.goalId);

  const resultRows = (entries: readonly PacketGoalResult[]) => (
    <ul style={{ margin: 0, paddingLeft: 0, listStyle: 'none', display: 'grid', gap: 8 }}>
      {entries.map((entry) => (
        <li
          key={entry.goalId}
          data-testid="packet-result-row"
          data-goal={entry.goalId}
          data-code={entry.code}
          data-passed={String(entry.passed)}
          style={{ display: 'grid', gap: 2 }}
        >
          <span style={{ fontWeight: 700 }}>
            <span aria-hidden="true">{entry.passed ? '✓ ' : '✗ '}</span>
            {goalLabel(entry)}
            <span style={{ position: 'absolute', left: -9999 }}>
              {entry.passed ? t('(met)', '（できている）') : t('(not met)', '（まだ）')}
            </span>
          </span>
          {entry.passed ? null : (
            <span data-testid="packet-result-message">{entry.message[locale]}</span>
          )}
        </li>
      ))}
    </ul>
  );

  const box: CSSProperties = { ...CARD, display: 'grid', gap: 10 };

  return (
    <div
      className="packet-page"
      data-testid="packet-exercise"
      data-exercise-id={exercise.id}
      data-kind={exercise.kind}
    >
      <style>{LAYOUT_CSS}</style>
      <div className="packet-diagram" ref={diagramRef}>
        <ExerciseDiagram
          topology={exercise.topology}
          replay={replay}
          highlightNodeId={null}
          label={t('The network of this exercise', 'この問題のネットワーク')}
          locale={locale}
        />
      </div>
      <div className="packet-panel">
        <section style={box} aria-label={t('The task', '課題')}>
          <h2 style={{ margin: 0, fontSize: 20 }} data-testid="packet-title">
            {exercise.title[locale]}
          </h2>
          <p data-testid="packet-task" style={{ margin: 0, fontWeight: 700 }}>
            {exercise.task[locale]}
          </p>
          <p data-testid="packet-rule" style={{ margin: 0 }}>
            {exercise.rule[locale]}
          </p>
          <div>
            <button
              type="button"
              data-testid="packet-brief-toggle"
              aria-expanded={briefOpen}
              onClick={() => setBriefOpen(!briefOpen)}
              style={{
                ...SECONDARY,
                border: 'none',
                padding: 0,
                background: 'none',
                color: 'var(--netlab-accent-cyan)',
              }}
            >
              {briefOpen
                ? t('Hide the story', '説明をとじる')
                : t('Read more', 'くわしい説明を読む')}
            </button>
          </div>
          {briefOpen ? (
            <p data-testid="packet-brief" style={{ margin: 0 }}>
              {exercise.brief[locale]}
            </p>
          ) : null}
        </section>

        {facts.macs.length + facts.mtus.length + facts.lists.length + facts.tunnels.length > 0 ? (
          <section
            data-testid="packet-facts"
            style={box}
            aria-label={t('On the diagram', '図の補足')}
          >
            {facts.mtus.length > 0 ? (
              <div data-testid="packet-facts-mtus">
                <strong>{t('Cable limits (MTU)', '回線の上限（MTU）')}</strong>
                <ul style={{ margin: 0 }}>
                  {facts.mtus.map((fact) => (
                    <li key={fact.id}>{fact.text[locale]}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {facts.lists.length > 0 ? (
              <div data-testid="packet-facts-lists">
                <strong>{t('Router lists (ACL)', 'ルータの一覧（ACL）')}</strong>
                <ul style={{ margin: 0 }}>
                  {facts.lists.map((fact) => (
                    <li key={fact.id}>{fact.text[locale]}</li>
                  ))}
                </ul>
                <p style={{ ...MUTED, margin: 0, fontSize: 14 }}>
                  {t(
                    'Traffic that fits no "allow" line is refused.',
                    'どの「通す」行にも当てはまらない通信は止められます。',
                  )}
                </p>
              </div>
            ) : null}
            {facts.tunnels.length > 0 ? (
              <div data-testid="packet-facts-tunnels">
                <strong>{t('Tunnels and labels', 'トンネルとラベル')}</strong>
                <ul style={{ margin: 0, fontFamily: 'ui-monospace, monospace', fontSize: 14 }}>
                  {facts.tunnels.map((fact) => (
                    <li key={fact.id}>{fact.text[locale]}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {facts.macs.length > 0 ? (
              <div data-testid="packet-facts-macs">
                <strong>{t('MAC addresses', 'MAC アドレス')}</strong>
                <ul style={{ margin: 0, fontFamily: 'ui-monospace, monospace', fontSize: 14 }}>
                  {facts.macs.map((fact) => (
                    <li key={fact.id}>{fact.text[locale]}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        ) : null}

        <section
          style={box}
          aria-label={t('Your answer', 'あなたの答え')}
          data-testid="packet-answer"
        >
          {exercise.kind === 'read-packet' ? (
            <>
              {exercise.packets.map((packet, index) => (
                <PacketLayers
                  key={index}
                  packet={packet}
                  fields={[]}
                  entered={{}}
                  onEnter={() => undefined}
                  slot={slot}
                  disabled
                  showFrame={showFrame}
                  drafts={[]}
                  testId={`packet-captured-${index + 1}`}
                  title={
                    exercise.packets.length > 1
                      ? t(
                          `Packet ${index === 0 ? 'A' : 'B'}`,
                          `パケット ${index === 0 ? 'A' : 'B'}`,
                        )
                      : t('The packet, as it left the sender', '送り主から出たときのパケット')
                  }
                />
              ))}
              <Questions
                questions={exercise.questions}
                picks={draft.picks}
                onPick={(id, value) => change({ ...draft, picks: { ...draft.picks, [id]: value } })}
                missing={shownDrafts ? missing.questions : []}
                slot={slot}
                disabled={busy || settled}
              />
              {exercise.fix && exercise.packets[0] ? (
                <PacketLayers
                  packet={exercise.packets[0]}
                  fields={exercise.fix.fields}
                  entered={draft.values}
                  onEnter={onEnter}
                  slot={slot}
                  disabled={busy || settled}
                  showFrame={showFrame}
                  drafts={shownDrafts ? [...fieldDrafts, ...missing.fields] : []}
                  testId="packet-fix"
                  title={t('Then correct it so that it gets through', 'そのあと、届くように直す')}
                />
              ) : null}
            </>
          ) : exercise.kind === 'fragment' ? (
            <>
              <p style={{ margin: 0 }} data-testid="fragment-given">
                {t(
                  `The packet: ${exercise.payloadBytes} bytes of data, ${exercise.packet.carries.toUpperCase()}. The narrow cable: MTU ${exercise.mtu} bytes.`,
                  `パケット：データ ${exercise.payloadBytes} バイト（${exercise.packet.carries.toUpperCase()}）。細い回線：MTU ${exercise.mtu} バイト。`,
                )}
              </p>
              <FragmentTable
                exercise={exercise}
                rows={draft.rows}
                onRows={(rows) => change({ ...draft, rows })}
                disabled={busy || settled}
                drafts={shownDrafts ? rowDrafts : []}
              />
            </>
          ) : (
            <PacketLayers
              packet={exercise.packet}
              fields={exercise.fields}
              entered={draft.values}
              onEnter={onEnter}
              slot={slot}
              disabled={busy || settled}
              showFrame={showFrame}
              drafts={shownDrafts ? [...fieldDrafts, ...missing.fields] : []}
              testId="packet-build"
              title={t('The packet', 'パケット')}
            />
          )}
          {refused ? (
            <p
              data-testid="packet-refused"
              data-reason={refused}
              style={{ margin: 0, color: 'var(--netlab-accent-orange)' }}
            >
              {refused === 'nothing'
                ? t(
                    'Nothing is filled in yet: there is nothing to check.',
                    'まだ何も入れていないので、たしかめられません。',
                  )
                : refused === 'unfinished'
                  ? t(
                      'Part of the answer is missing (a marked box is empty, or a marked question has no answer), so nothing was checked. Fill it in, then press Check. This press has not been counted.',
                      '答えがまだそろっていません（印の付いた欄が空いているか、印の付いた問いに答えていません）。なので、たしかめていません。うめてから「たしかめる」を押してください。この 1 回は数えていません。',
                    )
                  : t(
                      'The marked box is not finished, so nothing was checked. Finish it, then press Check. This press has not been counted.',
                      '印の付いた欄がまだ途中なので、たしかめていません。直してから「たしかめる」を押してください。この 1 回は数えていません。',
                    )}
            </p>
          ) : null}
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            {settled ? (
              <button type="button" data-testid="packet-next" onClick={onNext} style={PRIMARY}>
                {t('Next exercise →', 'つぎの問題へ →')}
              </button>
            ) : (
              <button
                type="button"
                data-testid="packet-check"
                disabled={busy}
                onClick={() => void check()}
                style={PRIMARY}
              >
                {busy ? t('Sending…', '送っています…') : t('Check', 'たしかめる')}
              </button>
            )}
            {!settled ? (
              <>
                <button
                  type="button"
                  data-testid="packet-hint"
                  disabled={hintTier >= 3}
                  onClick={hint}
                  style={SECONDARY}
                >
                  {hintTier === 0 ? t('Hint', 'ヒント') : t('Another hint', 'つぎのヒント')}
                </button>
                <button
                  type="button"
                  data-testid="packet-reveal"
                  disabled={busy}
                  aria-expanded={asking}
                  onClick={() => setAsking(true)}
                  style={SECONDARY}
                >
                  {t('Show the answer', '答えを見る')}
                </button>
                <button type="button" data-testid="packet-skip" onClick={skip} style={SECONDARY}>
                  {judged === 0
                    ? t('Skip (counts as not solved)', 'とばす（「解けなかった」と数えます）')
                    : t('Leave it: next exercise', 'ここまでにして次の問題へ')}
                </button>
              </>
            ) : null}
          </div>
          {asking && !settled ? (
            <div
              role="group"
              aria-label={t('Show the answer?', '答えを見ますか？')}
              data-testid="packet-reveal-confirm"
              style={{ display: 'grid', gap: 8 }}
            >
              <p style={{ margin: 0 }}>
                {t(
                  'If you look at the answer, this exercise is not counted as solved. Show it?',
                  '答えを見ると、この問題は「解けた」には数えません。見ますか？',
                )}
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  data-testid="packet-reveal-yes"
                  onClick={() => void reveal()}
                  style={SECONDARY}
                >
                  {t('Yes, show the answer', 'はい、答えを見る')}
                </button>
                <button
                  type="button"
                  data-testid="packet-reveal-no"
                  onClick={() => setAsking(false)}
                  style={SECONDARY}
                >
                  {t('No, keep trying', 'いいえ、もう少し考える')}
                </button>
              </div>
            </div>
          ) : null}
          {answeredByPicks(exercise) ? (
            <p style={{ ...MUTED, margin: 0, fontSize: 14 }} data-testid="packet-first-check">
              {t(
                'You choose among a few answers here, so only a solve on the first Check counts.',
                'この問題は選ぶ問題なので、1 回目の「たしかめる」で解けたときだけ数えます。',
              )}
            </p>
          ) : null}
        </section>

        {revealed ? (
          <p data-testid="packet-revealed" style={{ ...box, margin: 0 }}>
            {t(
              'The answer is filled in and was sent on the simulator. This exercise is not counted as solved.',
              '答えを入れて、シミュレータで動かしました。この問題は「解けた」には数えません。',
            )}
          </p>
        ) : null}

        {shownTier > 0 ? (
          <section data-testid="packet-hints" style={box} aria-label={t('Hints', 'ヒント')}>
            {revealed ? (
              <strong>{t('How to find it yourself', '自分で見つけるには')}</strong>
            ) : null}
            {exercise.hints
              .filter((entry) => entry.tier <= shownTier)
              .map((entry) => (
                <p key={entry.tier} data-testid={`packet-hint-${entry.tier}`} style={{ margin: 0 }}>
                  {t(`Hint ${entry.tier}: `, `ヒント ${entry.tier}：`)}
                  {entry.text[locale]}
                </p>
              ))}
          </section>
        ) : null}

        {grade ? (
          <section
            ref={resultRef}
            tabIndex={-1}
            role="status"
            data-testid="packet-result"
            data-passed={String(grade.passed)}
            {...(stale ? { 'data-stale': '' } : {})}
            style={{
              ...box,
              borderColor: grade.passed ? '#0f766e' : 'var(--netlab-accent-orange)',
            }}
          >
            <strong data-testid="packet-result-summary">
              {stale
                ? t('You changed something since this Check.', 'このあと答えを変えました。')
                : grade.passed
                  ? t('Every goal is met.', 'すべてできています。')
                  : t(
                      'Not yet. What the simulator found:',
                      'まだです。シミュレータが見つけたこと：',
                    )}
            </strong>
            {passed && !revealed && counted !== 'solved' ? (
              <p data-testid="packet-result-counted" data-counted={counted} style={{ margin: 0 }}>
                {countedSentence(counted, checksToCount, t)}
              </p>
            ) : null}
            {exercise.kind === 'read-packet' && exercise.fix ? (
              <>
                <div data-testid="packet-result-questions">
                  <strong>{t('Your reading', '読み取り')}</strong>
                  {resultRows(grade.results.filter(isQuestion))}
                </div>
                <div data-testid="packet-result-fix">
                  <strong>{t('Your correction', '直したパケット')}</strong>
                  {resultRows(grade.results.filter((entry) => !isQuestion(entry)))}
                </div>
              </>
            ) : (
              resultRows(grade.results)
            )}
            {paths.some((path) => path.lines.length > 0) ? (
              <div>
                <strong>
                  {paths.length > 1
                    ? t('Where each packet went', 'それぞれのパケットの通った道')
                    : t('Where the packet went', 'パケットの通った道')}
                </strong>
                {paths.map((path, index) => (
                  <div key={index} data-testid={`packet-path-${index + 1}`}>
                    {path.name ? <div style={{ marginTop: 6 }}>{path.name[locale]}</div> : null}
                    <ol data-testid="packet-hops" style={{ margin: 0, paddingLeft: 24 }}>
                      {path.lines.map((hop) => (
                        <li key={hop.step} data-testid="packet-hop" data-note={String(hop.note)}>
                          {hop.note ? t('(note sent back) ', '（返ってきた知らせ）') : ''}
                          {labelOf(hop.nodeId)}：{hop.what[locale]}
                          {hop.start
                            ? t(
                                ` — leaves with TTL ${hop.ttl}`,
                                `（送り出したときの TTL ${hop.ttl}）`,
                              )
                            : t(` — TTL on arrival ${hop.ttl}`, `（着いたときの TTL ${hop.ttl}）`)}
                        </li>
                      ))}
                    </ol>
                  </div>
                ))}
              </div>
            ) : null}
          </section>
        ) : null}

        <LessonLinks lessons={exercise.lessons} />
      </div>
    </div>
  );
}
