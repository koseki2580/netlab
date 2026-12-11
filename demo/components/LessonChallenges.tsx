import { useEffect, useRef, useState } from 'react';
import { useT } from '../localeContext';
import { LESSON_CARD, LESSON_LABEL, lessonChoice } from './lessonStyles';

/** A sentence in both languages. */
export interface Bilingual {
  readonly en: string;
  readonly ja: string;
}

/**
 * One challenge: a goal the learner reaches with the lesson's own controls
 * (REQ-449). `reached` is what the lesson's model says about the current
 * settings; the lesson computes it, this component only shows it.
 */
export interface Challenge {
  readonly id: string;
  /** The goal, with any limit ("change one control only"). */
  readonly goal: Bilingual;
  /** Shown only on request. */
  readonly hint: Bilingual;
  /** Whether the current settings reach the goal. */
  readonly reached: boolean;
  /** Why a setting that reaches the goal works, with the model's numbers. */
  readonly why: Bilingual;
  /**
   * Ask for a number before the controls count (REQ-450): the value the model
   * says reaches the goal, how far an estimate may be off and still be close,
   * and the term of the mechanism that explains a larger gap.
   */
  readonly estimate?: {
    readonly unit: Bilingual;
    readonly value: number;
    readonly tolerance: number;
    readonly gap: Bilingual;
    /** What number to estimate, shown instead of a bare "First, estimate:" (REQ-450). */
    readonly question?: Bilingual;
    /** The explanation for an estimate below the value (else `gap`). */
    readonly gapLow?: Bilingual;
    /** The explanation for an estimate above the value (else `gap`). */
    readonly gapHigh?: Bilingual;
  };
}

const storageKey = (lessonId: string) => `netlab-challenges-${lessonId}`;
const estimateKey = (lessonId: string) => `netlab-challenge-estimates-${lessonId}`;

type Estimates = Readonly<Record<string, number>>;

function readEstimates(lessonId: string): Estimates {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(estimateKey(lessonId)) ?? '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>).filter(
        (entry): entry is [string, number] =>
          typeof entry[1] === 'number' && Number.isFinite(entry[1]),
      ),
    );
  } catch {
    return {};
  }
}

function writeEstimates(lessonId: string, estimates: Estimates): void {
  try {
    if (Object.keys(estimates).length === 0) window.localStorage.removeItem(estimateKey(lessonId));
    else window.localStorage.setItem(estimateKey(lessonId), JSON.stringify(estimates));
  } catch {
    // Storage may be unavailable; the estimate still counts for this visit.
  }
}

/**
 * Reached challenges with the explanation they had when reached: the
 * explanation describes the setting that reached the goal, so it must not
 * follow the controls once the learner moves on to the next challenge.
 * `null` means reached before explanations were kept (an older save).
 */
type Reached = Readonly<Record<string, Bilingual | null>>;

function readReached(lessonId: string): Reached {
  try {
    const raw = window.localStorage.getItem(storageKey(lessonId));
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    // An older save is a list of ids.
    if (Array.isArray(parsed)) {
      return Object.fromEntries(
        parsed.filter((id): id is string => typeof id === 'string').map((id) => [id, null]),
      );
    }
    if (parsed && typeof parsed === 'object') {
      const out: Record<string, Bilingual | null> = {};
      for (const [id, why] of Object.entries(parsed as Record<string, unknown>)) {
        const w = why as Partial<Bilingual> | null;
        out[id] =
          w && typeof w.en === 'string' && typeof w.ja === 'string' ? { en: w.en, ja: w.ja } : null;
      }
      return out;
    }
    return {};
  } catch {
    return {};
  }
}

function writeReached(lessonId: string, reached: Reached): void {
  try {
    if (Object.keys(reached).length === 0) window.localStorage.removeItem(storageKey(lessonId));
    else window.localStorage.setItem(storageKey(lessonId), JSON.stringify(reached));
  } catch {
    // Storage may be unavailable (private window); the challenges still work for this visit.
  }
}

/**
 * After a lesson's first reveal, the reverse of predicting: goals reached by
 * operating the lesson (REQ-449). A reached challenge stays reached, in this
 * browser, so the learner can move the controls on to the next one.
 */
export function LessonChallenges({
  lessonId,
  challenges,
  foldOn,
  pending = false,
}: {
  lessonId: string;
  challenges: readonly Challenge[];
  /**
   * Changes on each of the learner's sends: every explanation folds, so one
   * about an earlier send does not stay open beside a later one (REQ-499). A
   * challenge the send newly reaches opens again as usual.
   */
  foldOn?: number;
  /**
   * The send the challenges are read from is still travelling on the diagram:
   * nothing it reaches is ticked until the learner has seen it arrive (REQ-591).
   */
  pending?: boolean;
}) {
  const t = useT();
  const [remembered, setRemembered] = useState<Reached>(() => readReached(lessonId));
  /**
   * The challenges reached most recently: their explanations start open, and
   * every earlier one folds behind a toggle, so a long explanation does not
   * push the next goal out of sight. After a reload, the last one saved.
   */
  const [latest, setLatest] = useState<ReadonlySet<string>>(
    () => new Set(Object.keys(remembered).slice(-1)),
  );
  /** Explanations the learner opened or folded by hand. */
  const [folded, setFolded] = useState<Readonly<Record<string, boolean>>>({});
  const [hints, setHints] = useState<ReadonlySet<string>>(new Set());
  const [estimates, setEstimates] = useState<Estimates>(() => readEstimates(lessonId));
  const [drafts, setDrafts] = useState<Readonly<Record<string, string>>>({});
  /** The controls reach the goal, and an estimate came first when one is asked for. */
  const foldedFor = useRef(foldOn);
  // Before the newly-reached effect below, so a send that reaches a goal still opens it.
  useEffect(() => {
    if (foldedFor.current === foldOn) return;
    foldedFor.current = foldOn;
    setLatest(new Set());
    setFolded({});
  }, [foldOn]);
  const counts = (challenge: Challenge) =>
    !pending && challenge.reached && (!challenge.estimate || challenge.id in estimates);

  // Keep each newly reached challenge with the explanation of the setting that reached it.
  const newlyReached = challenges.filter(
    (challenge) =>
      counts(challenge) && (!(challenge.id in remembered) || !remembered[challenge.id]),
  );
  const newlyKey = newlyReached.map((c) => `${c.id}:${c.why.en}`).join('|');
  useEffect(() => {
    if (newlyReached.length === 0) return;
    const next: Record<string, Bilingual | null> = { ...remembered };
    for (const challenge of newlyReached) {
      // Re-insert so the save keeps the order the goals were reached in.
      delete next[challenge.id];
      next[challenge.id] = challenge.why;
    }
    setRemembered(next);
    writeReached(lessonId, next);
    setLatest(new Set(newlyReached.map((challenge) => challenge.id)));
    setFolded((current) => {
      const rest = { ...current };
      for (const challenge of newlyReached) delete rest[challenge.id];
      return rest;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- newlyKey stands for newlyReached
  }, [lessonId, newlyKey]);

  const isReached = (id: string) =>
    id in remembered || challenges.some((c) => c.id === id && counts(c));
  /** The explanation kept when reached; the live one only while the controls still reach it. */
  const whyOf = (challenge: Challenge): Bilingual | null =>
    remembered[challenge.id] ?? (counts(challenge) ? challenge.why : null);
  const count = challenges.filter((challenge) => isReached(challenge.id)).length;
  const whyOpen = (id: string) =>
    folded[id] ?? (latest.has(id) || newlyReached.some((challenge) => challenge.id === id));

  return (
    <section data-testid="challenges" style={LESSON_CARD} aria-label={t('Challenges', '挑戦')}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={LESSON_LABEL}>{t('Now make it happen', '自分で起こしてみよう')}</div>
        <div data-testid="challenges-count" data-reached={count} aria-live="polite">
          {t(`${count} / ${challenges.length} reached`, `${count} / ${challenges.length} 達成`)}
        </div>
      </div>
      <p style={{ margin: '4px 0 10px', lineHeight: 1.7 }}>
        {t(
          'Use this lesson’s controls to reach each goal. The lesson checks the settings you choose.',
          'このレッスンの操作で、それぞれの目標を実現してください。選んだ設定をレッスンが確かめます。',
        )}
      </p>
      <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 10 }}>
        {challenges.map((challenge) => {
          const reached = isReached(challenge.id);
          const hintOpen = hints.has(challenge.id);
          return (
            <li
              key={challenge.id}
              data-testid={`challenge-${challenge.id}`}
              data-reached={String(reached)}
              style={{ lineHeight: 1.7 }}
            >
              <div>
                <strong>{reached ? t('✓ Reached: ', '✓ 達成：') : t('Goal: ', '目標：')}</strong>
                {t(challenge.goal.en, challenge.goal.ja)}
              </div>
              {reached ? (
                (() => {
                  const why = whyOf(challenge);
                  const guess = estimates[challenge.id];
                  const est = challenge.estimate;
                  const open = whyOpen(challenge.id);
                  return (
                    <>
                      <button
                        type="button"
                        data-testid={`challenge-${challenge.id}-why-toggle`}
                        aria-expanded={open}
                        onClick={() =>
                          setFolded((current) => ({ ...current, [challenge.id]: !open }))
                        }
                        style={{ ...lessonChoice(open), marginTop: 6, width: 'auto' }}
                      >
                        {open
                          ? t('Fold the explanation', '説明をたたむ')
                          : t('Show why it works', 'うまくいく理由を見る')}
                      </button>
                      {open && (
                        <p
                          data-testid={`challenge-${challenge.id}-why`}
                          style={{ margin: '4px 0 0' }}
                        >
                          {why
                            ? t(why.en, why.ja)
                            : t(
                                'Reached earlier. Reach it again to see why that setting works.',
                                '以前に達成済みです。もう一度達成すると、その設定でうまくいく理由が出ます。',
                              )}
                        </p>
                      )}
                      {open && est && guess !== undefined && (
                        <p
                          data-testid={`challenge-${challenge.id}-estimate-result`}
                          data-close={String(Math.abs(guess - est.value) <= est.tolerance)}
                          style={{ margin: '4px 0 0' }}
                        >
                          {t(
                            `Your estimate: ${guess} ${est.unit.en}. The model: ${est.value} ${est.unit.en}.`,
                            `あなたの予想：${guess} ${est.unit.ja}。モデルの値：${est.value} ${est.unit.ja}。`,
                          )}{' '}
                          {Math.abs(guess - est.value) <= est.tolerance
                            ? t(
                                'Close: the mechanism you used is the one at work.',
                                '近い値です。使った考え方が、そのまま働いています。',
                              )
                            : (() => {
                                const g = (guess < est.value ? est.gapLow : est.gapHigh) ?? est.gap;
                                return t(g.en, g.ja);
                              })()}
                        </p>
                      )}
                    </>
                  );
                })()
              ) : (
                <>
                  {challenge.estimate &&
                    (challenge.id in estimates ? (
                      <p
                        data-testid={`challenge-${challenge.id}-estimate`}
                        style={{ margin: '4px 0 0' }}
                      >
                        {t(
                          `Your estimate: ${estimates[challenge.id]} ${challenge.estimate.unit.en}. Now reach it with the controls.`,
                          `あなたの予想：${estimates[challenge.id]} ${challenge.estimate.unit.ja}。操作で確かめてください。`,
                        )}
                      </p>
                    ) : (
                      <div
                        style={{
                          display: 'flex',
                          gap: 8,
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          marginTop: 6,
                        }}
                      >
                        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          {challenge.estimate.question ? (
                            <span data-testid={`challenge-${challenge.id}-estimate-question`}>
                              {t(challenge.estimate.question.en, challenge.estimate.question.ja)}
                            </span>
                          ) : (
                            t('First, estimate:', 'まず予想：')
                          )}
                          <input
                            type="number"
                            inputMode="decimal"
                            data-testid={`challenge-${challenge.id}-estimate-input`}
                            value={drafts[challenge.id] ?? ''}
                            onChange={(event) =>
                              setDrafts((d) => ({ ...d, [challenge.id]: event.target.value }))
                            }
                            style={{
                              width: 110,
                              minHeight: 44,
                              fontSize: 16,
                              background: 'var(--netlab-bg-surface)',
                              color: 'var(--netlab-text-primary)',
                              border: '1px solid var(--netlab-border-strong)',
                              borderRadius: 6,
                              padding: '0 8px',
                            }}
                          />
                          {t(challenge.estimate.unit.en, challenge.estimate.unit.ja)}
                        </label>
                        <button
                          type="button"
                          data-testid={`challenge-${challenge.id}-estimate-set`}
                          disabled={!Number.isFinite(Number.parseFloat(drafts[challenge.id] ?? ''))}
                          onClick={() => {
                            const value = Number.parseFloat(drafts[challenge.id] ?? '');
                            if (!Number.isFinite(value)) return;
                            const next = { ...estimates, [challenge.id]: value };
                            setEstimates(next);
                            writeEstimates(lessonId, next);
                          }}
                          style={{ ...lessonChoice(false), width: 'auto' }}
                        >
                          {t('Lock in the estimate', '予想を決める')}
                        </button>
                        {challenge.reached && (
                          <p
                            data-testid={`challenge-${challenge.id}-estimate-first`}
                            style={{ margin: 0, flexBasis: '100%' }}
                          >
                            {t(
                              'The settings reach the goal, but it counts only after an estimate: estimate first, then check.',
                              '設定は目標に届いていますが、予想を決めてから確かめたときだけ達成になります。先に予想してください。',
                            )}
                          </p>
                        )}
                      </div>
                    ))}
                  <button
                    type="button"
                    data-testid={`challenge-${challenge.id}-hint-button`}
                    aria-expanded={hintOpen}
                    onClick={() =>
                      setHints((open) => {
                        const next = new Set(open);
                        if (next.has(challenge.id)) next.delete(challenge.id);
                        else next.add(challenge.id);
                        return next;
                      })
                    }
                    style={{ ...lessonChoice(hintOpen), marginTop: 6, width: 'auto' }}
                  >
                    {hintOpen
                      ? t('Hide the hint', 'ヒントを隠す')
                      : t('Show a hint', 'ヒントを見る')}
                  </button>
                  {hintOpen && (
                    <p data-testid={`challenge-${challenge.id}-hint`} style={{ margin: '6px 0 0' }}>
                      {t(challenge.hint.en, challenge.hint.ja)}
                    </p>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ol>
      {count > 0 && (
        <button
          type="button"
          data-testid="challenges-reset"
          onClick={() => {
            setRemembered({});
            writeReached(lessonId, {});
            setLatest(new Set());
            setFolded({});
            setEstimates({});
            writeEstimates(lessonId, {});
            setDrafts({});
          }}
          style={{ ...lessonChoice(false), marginTop: 12, width: 'auto' }}
        >
          {t('Start the challenges again', '挑戦をやり直す')}
        </button>
      )}
    </section>
  );
}
