import type { CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useGalleryLocale, useT } from '../localeContext';
import {
  OFFERED_LEVELS,
  exerciseById,
  levelTemplates,
  nextForLearner,
  type TemplateInfo,
} from './exerciseSource';
import type { DeviceLevel, ExerciseLevel } from './model/types';
import { PACKET_LEVEL_NAMES, packetLevelPath } from './packet/packetSource';
import type { AttemptStore } from './store/attemptStore';
import { isAttempted, isSolved, levelSummary } from './store/estimate';
import { CYCLE_SET_SIZE, cycleReport, recordLessonOpened, startCycle } from './store/studyCycle';
import type { AttemptRecord, StudyCycle } from './store/types';
import { CeilingNote } from './ui/CeilingNote';
import { cycleStage, latestCycle } from './ui/cycleFlow';
import { LessonLinks } from './ui/ExerciseParts';
import { LevelLines } from './ui/LevelLines';
import {
  BEFORE_AND_AFTER,
  ExerciseShell,
  LEVEL_NAMES,
  MEASURE_FIRST,
  exercisePath,
  outcomeWords,
  parseLevel,
} from './ui/pageParts';
import { CARD, COLUMN, LINK, MUTED, PAGE, PRIMARY, SECONDARY } from './ui/styles';
import { StorageNotice, useExerciseStore } from './ui/useExerciseStore';

const RECENT = 8;

const TAP: CSSProperties = {
  ...LINK,
  display: 'inline-flex',
  alignItems: 'center',
  minHeight: 44,
};

/** The before/after card: what to do next in the cycle, or the offer to start one. */
function CycleCard({
  level,
  templates,
  cycle,
  attempts,
  store,
  now,
}: {
  level: ExerciseLevel;
  templates: readonly TemplateInfo[];
  cycle: StudyCycle | undefined;
  attempts: readonly AttemptRecord[];
  store: AttemptStore;
  now: () => number;
}) {
  const t = useT();
  const locale = useGalleryLocale();
  const navigate = useNavigate();
  const stage = cycle ? cycleStage(cycle, attempts) : null;

  const begin = () => {
    // A new cycle starts one template further on, so repeated cycles cover the level.
    const turn = store.getState().cycles.filter((entry) => entry.level === level).length;
    const ids = templates.map((template) => template.id);
    const rotated = [...ids.slice(turn % ids.length), ...ids.slice(0, turn % ids.length)];
    const created = startCycle(level, rotated.slice(0, CYCLE_SET_SIZE), now());
    store.saveCycle(created);
    const first = created.preExerciseIds[0];
    if (first) void navigate(exercisePath(first, { context: 'pre', cycleId: created.id }));
  };

  const startButton = (label: string) => (
    <div>
      <button type="button" data-testid="exercises-cycle-start" onClick={begin} style={SECONDARY}>
        {label}
      </button>
    </div>
  );

  const body = (() => {
    if (!cycle || !stage) {
      return (
        <>
          <p style={{ margin: 0 }}>
            {t(
              `Going to study first? Do ${CYCLE_SET_SIZE} exercises now, study the lessons, then do ${CYCLE_SET_SIZE} similar ones and see what changed. The ${CYCLE_SET_SIZE} you do before studying are not counted toward the level.`,
              `これから勉強するなら、いま ${CYCLE_SET_SIZE} 問解き、レッスンで学び、そのあと似た ${CYCLE_SET_SIZE} 問を解いて、どれだけ解けるようになったかを見られます。勉強の前の ${CYCLE_SET_SIZE} 問は、レベルの判定には入れていません。`,
            )}
          </p>
          {startButton(MEASURE_FIRST[locale])}
        </>
      );
    }
    if (stage.stage === 'pre') {
      return (
        <>
          <p style={{ margin: 0 }}>
            {t(
              `Before studying: ${stage.done} of ${stage.total} done.`,
              `学ぶ前の確認：${stage.total} 問中 ${stage.done} 問まで進みました。`,
            )}
          </p>
          <div>
            <Link
              to={exercisePath(stage.nextId, { context: 'pre', cycleId: cycle.id })}
              data-testid="exercises-cycle-continue"
              style={PRIMARY}
            >
              {t('Continue the “before” set', '学ぶ前の確認をつづける')}
            </Link>
          </div>
        </>
      );
    }
    if (stage.stage === 'study') {
      const report = cycleReport(cycle, attempts);
      const allSolved = report.before.total > 0 && report.before.solved === report.before.total;
      const lessons = [
        ...new Set(
          report.templates
            .filter((entry) => entry.before.solved < entry.before.total)
            .flatMap(
              (entry) =>
                templates.find((template) => template.id === entry.templateId)?.lessons ?? [],
            ),
        ),
      ];
      return (
        <>
          <p data-testid="exercises-cycle-before" style={{ margin: 0 }}>
            {allSolved
              ? t(
                  `Before studying you solved all ${report.before.total}. After the lessons, check with ${report.before.total} similar ones.`,
                  `学ぶ前は ${report.before.total} 問とも解けました。レッスンのあとに、似た ${report.before.total} 問で確かめましょう。`,
                )
              : t(
                  `Before studying you solved ${report.before.solved} of ${report.before.total} without help.${lessons.length > 0 ? ' These lessons teach what you did not solve.' : ''} After studying, check with ${report.before.total} similar ones.`,
                  `学ぶ前は、${report.before.total} 問中 ${report.before.solved} 問をヒントなしで解けました。${lessons.length > 0 ? '解けなかった問題の内容は、下のレッスンで学べます。' : ''}学んだあとに、似た ${report.before.total} 問で確かめましょう。`,
                )}
          </p>
          {/* Beside "you solved all 4" the level said "0 exercises so far": the two count different things. */}
          <p
            data-testid="exercises-cycle-not-counted"
            style={{ ...MUTED, margin: 0, fontSize: 14 }}
          >
            {t(
              `The ${report.before.total} exercises before studying are not counted toward the level.`,
              `学ぶ前の ${report.before.total} 問は、レベルの判定には入れていません。`,
            )}
          </p>
          <LessonLinks
            lessons={lessons}
            onOpen={(path) => store.saveCycle(recordLessonOpened(cycle, path))}
          />
          {stage.nextId ? (
            <div>
              <Link
                to={exercisePath(stage.nextId, { context: 'post', cycleId: cycle.id })}
                data-testid="exercises-cycle-again"
                style={PRIMARY}
              >
                {t('Measure after studying', '学んだあとに測る')}
              </Link>
            </div>
          ) : null}
        </>
      );
    }
    if (stage.stage === 'post') {
      return (
        <>
          <p style={{ margin: 0 }}>
            {t(
              `After studying: ${stage.done} of ${stage.total} done.`,
              `学んだあとの確認：${stage.total} 問中 ${stage.done} 問まで進みました。`,
            )}
          </p>
          <div>
            <Link
              to={exercisePath(stage.nextId, { context: 'post', cycleId: cycle.id })}
              data-testid="exercises-cycle-continue"
              style={PRIMARY}
            >
              {t('Continue the “after” set', '学んだあとの確認をつづける')}
            </Link>
          </div>
        </>
      );
    }
    const report = cycleReport(cycle, attempts);
    return (
      <>
        <p data-testid="exercises-cycle-result" style={{ margin: 0 }}>
          {t(
            `Before studying: ${report.before.solved} of ${report.before.total} solved without help. After: ${report.after.solved} of ${report.after.total}.`,
            `学ぶ前：${report.before.total} 問中 ${report.before.solved} 問。学んだあと：${report.after.total} 問中 ${report.after.solved} 問（どちらもヒントなしで解けた数）。`,
          )}{' '}
          <Link to="/exercises/report" style={LINK}>
            {t('See it per kind of task', '問題の種類ごとに見る')}
          </Link>
        </p>
        <CeilingNote report={report} />
        {startButton(t('Measure again from the start', 'はじめからもう一度測る'))}
      </>
    );
  })();

  return (
    <section data-testid="exercises-cycle" style={{ ...CARD, display: 'grid', gap: 10 }}>
      <h3 style={{ margin: 0, fontSize: 16 }}>{BEFORE_AND_AFTER[locale]}</h3>
      {body}
    </section>
  );
}

/**
 * An address that names a level with no exercises (level 4 today), or no level
 * at all. It used to ask for "5 more" exercises that do not exist, and any
 * other number quietly opened level 1 (REQ-675).
 */
function NoExercisesHere({ level }: { level: ExerciseLevel | undefined }) {
  const t = useT();
  const locale = useGalleryLocale();
  return (
    <div style={PAGE}>
      <div style={COLUMN}>
        <Link to="/exercises" style={TAP}>
          {t('← All levels', '← レベルの一覧へ')}
        </Link>
        <section
          data-testid="exercises-level-none"
          style={{ ...CARD, display: 'grid', gap: 10, justifyItems: 'start' }}
        >
          <h2 style={{ margin: 0, fontSize: 20 }}>
            {level
              ? t(
                  `Level ${level} has no hands-on exercises yet`,
                  `レベル ${level} の実習問題は、まだありません`,
                )
              : t('There is no such level', 'そのレベルはありません')}
          </h2>
          {level ? (
            <>
              <p style={{ margin: 0 }}>
                {t(
                  'You can practise finding several faults at once here:',
                  'いくつもの原因を見つける練習は、ここでできます：',
                )}
              </p>
              <Link to={packetLevelPath(4)} data-testid="exercises-none-packet" style={PRIMARY}>
                {t('Packet exercises, level 4', 'パケットの実習 レベル 4')}:{' '}
                {PACKET_LEVEL_NAMES[4][locale]} →
              </Link>
              <Link to="/exercises/level/3" data-testid="exercises-none-level-3" style={TAP}>
                {t('Hands-on exercises, level 3', '実習問題 レベル 3')}: {LEVEL_NAMES[3][locale]} →
              </Link>
            </>
          ) : null}
        </section>
      </div>
    </div>
  );
}

interface LevelPageProps {
  readonly store?: AttemptStore;
  readonly now?: () => number;
}

export function LevelPageBody(props: LevelPageProps) {
  const level = parseLevel(useParams<{ level: string }>().level);
  return level && OFFERED_LEVELS.includes(level) ? (
    <LevelBody {...props} level={level} />
  ) : (
    <NoExercisesHere level={level} />
  );
}

function LevelBody({
  store: injected,
  now = () => Date.now(),
  level,
}: LevelPageProps & { readonly level: DeviceLevel }) {
  const t = useT();
  const locale = useGalleryLocale();
  const { store, state } = useExerciseStore(injected);

  const templates = levelTemplates(level);
  const mine = state.attempts.filter((attempt) => attempt.level === level);
  const summary = levelSummary(state.attempts, level);
  const weakest = templates.find((template) => template.id === summary.weakestTemplateId);
  const nextId = nextForLearner(level, state.attempts);
  /** Distinct exercises of a template solved without help. */
  const solvedOf = (templateId: string) =>
    new Set(
      mine
        .filter((attempt) => attempt.templateId === templateId && isSolved(attempt))
        .map((a) => a.exerciseId),
    ).size;

  // The before/after measurement is for a learner who has not begun the level,
  // or is in the middle of one: for them it comes first. It used to be at the
  // very bottom, under other words than the hub's link to it.
  const cycle = latestCycle(state.cycles, level);
  const cycleOpen = cycle !== undefined && cycleStage(cycle, state.attempts).stage !== 'done';
  const cycleFirst = cycleOpen || !mine.some(isAttempted);
  const cycleCard =
    templates.length > 0 ? (
      <CycleCard
        level={level}
        templates={templates}
        cycle={cycle}
        attempts={state.attempts}
        store={store}
        now={now}
      />
    ) : null;

  return (
    <div style={PAGE}>
      <div style={COLUMN}>
        <Link to="/exercises" style={TAP}>
          {t('← All levels', '← レベルの一覧へ')}
        </Link>

        <StorageNotice store={store} />

        {cycleFirst ? cycleCard : null}

        <section
          data-testid={`exercises-level-${level}`}
          style={{ ...CARD, display: 'grid', gap: 10 }}
        >
          <h2 style={{ margin: 0, fontSize: 20 }}>
            {t(`Level ${level}`, `レベル ${level}`)}
            <span style={{ fontWeight: 400 }}> — {LEVEL_NAMES[level][locale]}</span>
          </h2>
          <LevelLines summary={summary} attempts={state.attempts} />
          {nextId ? (
            <div>
              <Link
                to={exercisePath(nextId)}
                data-testid={`exercises-start-${level}`}
                style={PRIMARY}
              >
                {t('Next exercise →', '次の問題へ →')}
              </Link>
            </div>
          ) : (
            <p style={{ ...MUTED, margin: 0 }}>
              {t('No exercises at this level yet.', 'このレベルの問題は、まだありません。')}
            </p>
          )}
        </section>

        {cycleFirst ? null : cycleCard}

        {weakest ? (
          <section data-testid="exercises-weakest" style={{ ...CARD, display: 'grid', gap: 6 }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>
              {t('Worth another look', 'もう一度見ておきたいところ')}
            </h3>
            <p style={{ margin: 0 }}>
              {t(
                `The kind of task you have left unsolved most often lately: “${weakest.title.en}”.`,
                `最近いちばん解けていない種類は「${weakest.title.ja}」です。`,
              )}
            </p>
            <LessonLinks lessons={weakest.lessons} />
          </section>
        ) : null}

        {templates.length > 0 ? (
          <section data-testid="exercises-kinds" style={{ ...CARD, display: 'grid', gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>
              {t('Kinds of task at this level', 'このレベルの問題の種類')}
            </h3>
            <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 4 }}>
              {templates.map((template) => {
                const solved = solvedOf(template.id);
                // What the level rule says of this kind, first; the other number is named for what it is.
                const settled = !summary.missingKinds.includes(template.id);
                return (
                  <li
                    key={template.id}
                    data-testid={`exercises-kind-${template.id}`}
                    data-solved={solved}
                    data-settled={String(settled)}
                  >
                    {template.title[locale]}
                    <span>
                      {' — '}
                      {settled ? t('✓ this kind is done', '✓ この種類は OK') : t('not yet', 'まだ')}
                    </span>
                    <span style={MUTED}>
                      {t(
                        ` (solved so far, in all: ${solved})`,
                        `（これまでに解いた数：${solved} 問）`,
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {mine.length > 0 ? (
          <section data-testid="exercises-recent" style={{ ...CARD, display: 'grid', gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>
              {t('What you did lately', '最近やった問題')}
            </h3>
            <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 2 }}>
              {[...mine]
                .reverse()
                .slice(0, RECENT)
                .map((attempt) => (
                  <li key={attempt.id}>
                    <Link
                      to={exercisePath(attempt.exerciseId)}
                      style={{
                        ...LINK,
                        display: 'inline-flex',
                        alignItems: 'center',
                        minHeight: 44,
                      }}
                    >
                      {exerciseById(attempt.exerciseId, locale)?.title[locale] ??
                        attempt.exerciseId}
                    </Link>
                    <span> — {outcomeWords(attempt)[locale]}</span>
                  </li>
                ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}

export default function LevelPage() {
  return (
    <ExerciseShell
      title={{ en: 'Hands-on exercises: a level', ja: '実習問題：レベルの内容' }}
      desc={{
        en: 'Where you stand at this level, and the next exercise.',
        ja: 'このレベルでの、いまの状況と次の問題。',
      }}
    >
      <LevelPageBody />
    </ExerciseShell>
  );
}
