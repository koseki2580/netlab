import { Link } from 'react-router-dom';
import { useGalleryLocale, useT } from '../localeContext';
import { exercisePool, nextForLearner } from './exerciseSource';
import type { AttemptStore } from './store/attemptStore';
import { EXERCISE_LEVELS, isAttempted, levelSummary } from './store/estimate';
import { LevelLines } from './ui/LevelLines';
import { ExerciseShell, LEVEL_NAMES, MEASURE_FIRST, exercisePath } from './ui/pageParts';
import { CARD, COLUMN, LINK, MUTED, PAGE, PRIMARY, SECONDARY } from './ui/styles';
import { StorageNotice, useExerciseStore } from './ui/useExerciseStore';

/**
 * The levels that have exercises. A level with none is not offered: "no
 * exercises at this level yet" read as a dead end (REQ-624).
 */
const OFFERED_LEVELS = EXERCISE_LEVELS.filter((level) => exercisePool(level).length > 0);

/**
 * The way in: the levels that have exercises, each with where the learner stands in one sentence
 * and one button that opens the next exercise of that level.
 */
export function ExerciseHubBody({ store: injected }: { store?: AttemptStore }) {
  const t = useT();
  const locale = useGalleryLocale();
  const { store, state } = useExerciseStore(injected);
  const placed = state.placement;

  // The level the learner is at: the first one not cleared yet.
  const atLevel =
    OFFERED_LEVELS.find((level) => levelSummary(state.attempts, level).status !== 'cleared') ??
    OFFERED_LEVELS[OFFERED_LEVELS.length - 1];
  return (
    <div style={PAGE}>
      <div style={COLUMN}>
        <header style={{ display: 'grid', gap: 6, color: 'var(--netlab-text-primary)' }}>
          <h2 style={{ margin: 0, fontSize: 22 }}>{t('Hands-on exercises', '実習問題')}</h2>
          <p style={{ margin: 0, lineHeight: 1.8 }}>
            {t(
              'Each exercise gives you a small network that does not work yet. Change its settings, press Check, and the simulator tells you whether it works.',
              'うまく動いていない小さなネットワークが出てきます。設定を変えて「たしかめる」を押すと、動くかどうかをシミュレータが教えてくれます。',
            )}
          </p>
        </header>

        <StorageNotice store={store} />

        <section style={{ ...CARD, display: 'grid', gap: 8 }}>
          <p style={{ margin: 0 }}>
            {placed
              ? t(
                  `Your level check suggested starting at level ${Math.max(1, placed.level)}.`,
                  `レベル判定の結果は「レベル ${Math.max(1, placed.level)} から」でした。`,
                )
              : t(
                  'Not sure where to start? A short check of a few exercises finds your level.',
                  'どこから始めるか迷ったら、数問のレベル判定で、合うレベルがわかります。',
                )}
          </p>
          <div>
            <Link to="/exercises/placement" data-testid="exercises-placement" style={SECONDARY}>
              {placed
                ? t('Check my level again', 'もう一度レベル判定をする')
                : t('Find my level', 'レベル判定をする')}
            </Link>
          </div>
        </section>

        {OFFERED_LEVELS.map((level) => {
          const mine = state.attempts.filter((attempt) => attempt.level === level);
          // "Continue" is for a level the learner has worked at, not one they only opened.
          const begun = mine.some(isAttempted);
          const summary = levelSummary(state.attempts, level);
          // The same answer as on the level's own page and on "next" (`nextForLearner`).
          const nextId = nextForLearner(level, state.attempts);
          return (
            <section
              key={level}
              data-testid={`exercises-level-${level}`}
              aria-label={t(`Level ${level}`, `レベル ${level}`)}
              style={{ ...CARD, display: 'grid', gap: 10 }}
            >
              <h3 style={{ margin: 0, fontSize: 18 }}>
                {t(`Level ${level}`, `レベル ${level}`)}
                <span style={{ fontWeight: 400 }}> — {LEVEL_NAMES[level][locale]}</span>
              </h3>
              <LevelLines summary={summary} attempts={state.attempts} />
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                {nextId ? (
                  <Link
                    to={exercisePath(nextId)}
                    data-testid={`exercises-start-${level}`}
                    style={PRIMARY}
                  >
                    {begun
                      ? t(`Continue level ${level}`, `レベル ${level} をつづける`)
                      : t(`Start level ${level}`, `レベル ${level} をはじめる`)}
                  </Link>
                ) : (
                  <span data-testid={`exercises-empty-${level}`} style={MUTED}>
                    {t('No exercises at this level yet.', 'このレベルの問題は、まだありません。')}
                  </span>
                )}
                <Link
                  to={`/exercises/level/${level}`}
                  data-testid={`exercises-level-link-${level}`}
                  style={{ ...LINK, display: 'inline-flex', alignItems: 'center', minHeight: 44 }}
                >
                  {t('What this level covers', 'このレベルの内容を見る')}
                </Link>
              </div>
              {/* The before/after comparison lived on the level's page alone, and a newcomer never met it. */}
              {level === atLevel && nextId ? (
                <p data-testid="exercises-hub-cycle" style={{ margin: 0, fontSize: 15 }}>
                  {t(
                    'Going to study first? Measure before and after, and see what the lessons changed: ',
                    'これから勉強するなら、勉強の前と後でくらべて、どれだけ解けるようになったかを見られます：',
                  )}
                  <Link
                    to={`/exercises/level/${level}`}
                    data-testid="exercises-hub-cycle-link"
                    style={{ ...LINK, display: 'inline-flex', alignItems: 'center', minHeight: 44 }}
                  >
                    {MEASURE_FIRST[locale]}
                  </Link>
                </p>
              ) : null}
            </section>
          );
        })}

        <section
          data-testid="exercises-packet-track"
          aria-label={t('Packet exercises', 'パケットの実習')}
          style={{ ...CARD, display: 'grid', gap: 8 }}
        >
          <h3 style={{ margin: 0, fontSize: 18 }}>{t('Packet exercises', 'パケットの実習')}</h3>
          <p style={{ margin: 0 }}>
            {t(
              'A track of its own, with its own levels: build a packet, say how it is split, read where it stopped.',
              'レベルの分け方が別の実習です。パケットを組み立て、分割のしかたを答え、どこで止まったかを読みます。',
            )}
          </p>
          <div>
            <Link to="/exercises/packet" data-testid="exercises-packet-link" style={SECONDARY}>
              {t('Go to the packet exercises', 'パケットの実習へ')}
            </Link>
          </div>
        </section>

        <div>
          <Link to="/exercises/report" data-testid="exercises-report" style={SECONDARY}>
            {t('My record, and saving it', '自分の記録を見る・保存する')}
          </Link>{' '}
          <Link to="/path" data-testid="exercises-path-link" style={SECONDARY}>
            {t('The learning path: 7 stages', '学習の道すじ（7 つのステージ）')}
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function ExerciseHub() {
  return (
    <ExerciseShell
      title={{ en: 'Hands-on exercises', ja: '実習問題' }}
      desc={{
        en: `Fix a small network by changing its settings; ${OFFERED_LEVELS.length} levels.`,
        ja: `設定を変えて、小さなネットワークを直します。${OFFERED_LEVELS.length} つのレベルがあります。`,
      }}
    >
      <ExerciseHubBody />
    </ExerciseShell>
  );
}
