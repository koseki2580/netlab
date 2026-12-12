import { useCallback, useMemo, useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import {
  currentIndex,
  grade,
  isComplete,
  recordAnswer,
  sessionProblem,
  sessionSummary,
  startSession,
  subnetFacts,
} from '../../learning/subnetting';
import type { GradeResult, SubnetProblem } from '../../learning/subnetting';
import { parseCidr } from '../../utils/cidr';
import { subnetExplanation, subnetKindLabelKey, subnetPrompt } from './drillI18n';
import { SubnetVisual } from './SubnetVisual';
import { AndBitGrid } from './AndBitGrid';
import {
  ConceptCallout,
  DrillFeedback,
  DrillFrame,
  drillCardStyle,
  drillInputStyle,
  pillButton,
  useDrillCompletion,
  useFocusWhen,
  useQuestionFocus,
} from './drillKit';

function placeholderKeyFor(problem: SubnetProblem): string {
  switch (problem.kind) {
    case 'prefix-from-mask':
      return 'learning.subnet.placeholder.prefix';
    case 'usable-host-count':
      return 'learning.subnet.placeholder.count';
    case 'subnet-mask':
      return 'learning.subnet.placeholder.mask';
    default:
      return 'learning.subnet.placeholder.address';
  }
}

/**
 * Active-recall subnetting drill, run as a measurable session: a fixed number
 * of generated questions, immediate explained feedback per answer, and an
 * end-of-session mastery summary that tells the learner which subnet skills to
 * drill next. `generateProblem`/`grade`/session helpers are pure logic; every
 * learner-facing string routes through the i18n catalog (en/ja).
 */
export function SubnetDrillPanel({ seed = Date.now() }: { seed?: number }) {
  const { t } = useI18n();
  const [session, setSession] = useState(() => startSession(seed));
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState<GradeResult | null>(null);

  const problem = useMemo(() => sessionProblem(session), [session]);
  const facts = useMemo(() => {
    const { length } = parseCidr(problem.givenCidr);
    return subnetFacts(problem.givenCidr.split('/')[0] ?? '0.0.0.0', length);
  }, [problem]);
  const done = isComplete(session);
  const index = currentIndex(session);
  const isLast = index === session.length - 1;
  // The question's first control — the field, or 「はい」 — takes focus on a new question.
  const inputRef = useQuestionFocus<HTMLInputElement & HTMLButtonElement>(done ? 'done' : index);
  const summaryRef = useFocusWhen<HTMLHeadingElement>(done);
  useDrillCompletion(
    'subnet-drill',
    'Subnetting Practice',
    done,
    session.answers.filter((entry) => entry.correct).length,
    session.length,
  );

  const check = useCallback(() => {
    if (result || answer.trim() === '') return;
    setResult(grade(problem, answer));
  }, [answer, problem, result]);
  // A membership question is answered with a button, graded at once (REQ-621).
  const isYesNo = problem.kind === 'contains-host';
  const [pressed, setPressed] = useState<'yes' | 'no' | null>(null);
  const answerWith = useCallback(
    (choice: 'yes' | 'no') => {
      if (result) return;
      setPressed(choice);
      setResult(grade(problem, choice));
    },
    [problem, result],
  );

  const advance = useCallback(() => {
    if (!result) return;
    setSession((current) => recordAnswer(current, problem, result.correct));
    setAnswer('');
    setPressed(null);
    setResult(null);
  }, [problem, result]);

  const restart = useCallback(() => {
    setSession(startSession(seed + session.length));
    setAnswer('');
    setPressed(null);
    setResult(null);
  }, [seed, session.length]);

  // Localized prompt and explanation, built from the same problem data the
  // logic layer uses (drillI18n tests pin the en output to the grader text).
  const promptText = useMemo(() => {
    const { key, params } = subnetPrompt(problem);
    return t(key, params);
  }, [problem, t]);
  const localizedResult = useMemo(() => {
    if (!result) return null;
    const { key, params } = subnetExplanation(problem, facts, result.expected);
    // "yes" / "no" are said in the learner's words: 「はい」 / 「いいえ」.
    const expected =
      problem.kind === 'contains-host'
        ? t(`learning.subnet.answer.${result.expected}`)
        : result.expected;
    return { ...result, expected, explanation: t(key, params) };
  }, [facts, problem, result, t]);

  if (done) {
    const summary = sessionSummary(session);
    return (
      <DrillFrame idPrefix="subnet-drill">
        <div data-testid="subnet-drill-summary" style={drillCardStyle}>
          <h2
            ref={summaryRef}
            tabIndex={-1}
            style={{
              margin: 0,
              color: 'var(--netlab-text-primary)',
              fontSize: 18,
              outline: 'none',
            }}
          >
            {t('learning.drill.sessionComplete')}
          </h2>
          <div
            data-testid="subnet-drill-score"
            style={{ fontSize: 28, fontWeight: 800, color: 'var(--netlab-text-primary)' }}
          >
            {summary.correct} / {summary.total}
          </div>

          <SkillList
            testid="subnet-drill-mastered"
            label={t('learning.subnet.mastered')}
            accent="var(--netlab-accent-green)"
            kinds={summary.mastered}
          />
          <SkillList
            testid="subnet-drill-review"
            label={t('learning.subnet.review')}
            accent="var(--netlab-accent-yellow)"
            kinds={summary.review}
          />

          <button
            type="button"
            data-testid="subnet-drill-restart"
            onClick={restart}
            style={pillButton('var(--netlab-accent-blue)')}
          >
            {t('learning.drill.practiceAgain')}
          </button>
        </div>
      </DrillFrame>
    );
  }

  return (
    <DrillFrame idPrefix="subnet-drill">
      <div style={drillCardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <h2 style={{ margin: 0, color: 'var(--netlab-text-primary)', fontSize: 18 }}>
            {t('learning.subnet.title')}
          </h2>
          <span
            data-testid="subnet-drill-progress"
            style={{
              fontFamily: 'ui-monospace, monospace',
              fontSize: 13,
              color: 'var(--netlab-text-secondary)',
            }}
          >
            {t('learning.drill.progress', { current: index + 1, total: session.length })}
          </span>
        </div>

        <ConceptCallout idPrefix="subnet-drill" title={t('learning.subnet.primer.title')}>
          {/* The plain rule first — every beginner in the trial skipped a primer
              that opened with host bits and 2^n − 2. The bit-level view follows. */}
          <div data-testid="subnet-drill-primer-body" style={{ display: 'grid', gap: 8 }}>
            <p data-testid="subnet-drill-primer-rule" style={{ margin: 0 }}>
              {t('learning.subnet.primer.rule24')}
            </p>
            <p style={{ margin: 0 }}>{t('learning.subnet.primer.rule16')}</p>
            <p data-testid="subnet-drill-primer-bits" style={{ margin: 0 }}>
              <strong style={{ color: 'var(--netlab-text-primary)' }}>
                {t('learning.subnet.primer.bitsLead')}
              </strong>{' '}
              {t('learning.subnet.primer.body')}
            </p>
          </div>
        </ConceptCallout>

        {isYesNo ? (
          <>
            <p
              id="subnet-drill-prompt"
              data-testid="subnet-drill-prompt"
              style={{
                margin: 0,
                color: 'var(--netlab-text-primary)',
                fontSize: 16,
                lineHeight: 1.5,
              }}
            >
              {promptText}
            </p>
            <div
              role="group"
              aria-labelledby="subnet-drill-prompt"
              style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
            >
              {(['yes', 'no'] as const).map((choice) => (
                <button
                  key={choice}
                  ref={choice === 'yes' ? inputRef : undefined}
                  type="button"
                  data-testid={`subnet-drill-${choice}`}
                  aria-pressed={pressed === choice}
                  disabled={result !== null}
                  onClick={() => answerWith(choice)}
                  style={{
                    ...pillButton(
                      pressed === choice
                        ? 'var(--netlab-accent-blue)'
                        : 'var(--netlab-text-secondary)',
                    ),
                    minWidth: 96,
                    border:
                      pressed === choice
                        ? '2px solid var(--netlab-accent-blue)'
                        : '1px solid var(--netlab-learning-surface-border)',
                    cursor: result ? 'default' : 'pointer',
                  }}
                >
                  {t(`learning.subnet.answer.${choice}`)}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <label
              htmlFor="subnet-drill-answer"
              data-testid="subnet-drill-prompt"
              style={{ color: 'var(--netlab-text-primary)', fontSize: 16, lineHeight: 1.5 }}
            >
              {promptText}
            </label>

            <input
              id="subnet-drill-answer"
              data-testid="subnet-drill-input"
              ref={inputRef}
              value={answer}
              onChange={(event) => setAnswer(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  if (result) advance();
                  else check();
                }
              }}
              placeholder={t(placeholderKeyFor(problem))}
              aria-label={t('learning.subnet.answerLabel')}
              autoComplete="off"
              spellCheck={false}
              style={drillInputStyle}
            />

            {result === null && (
              <button
                type="button"
                data-testid="subnet-drill-check"
                onClick={check}
                disabled={answer.trim() === ''}
                style={{
                  ...pillButton('var(--netlab-accent-blue)'),
                  justifySelf: 'start',
                  opacity: answer.trim() === '' ? 0.5 : 1,
                }}
              >
                {t('learning.drill.check')}
              </button>
            )}
          </>
        )}

        <DrillFeedback idPrefix="subnet-drill" result={localizedResult} />

        {result !== null && (
          <button
            type="button"
            data-testid="subnet-drill-advance"
            onClick={advance}
            style={{ ...pillButton('var(--netlab-accent-green)'), justifySelf: 'start' }}
          >
            {isLast ? t('learning.drill.seeResults') : t('learning.drill.next')}
          </button>
        )}

        {/* Every answer ends as a visual lesson: the block, its usable range,
            and (for membership questions) where the asked address falls. */}
        {/* The AND, bit by bit, once the learner has answered (REQ-622). */}
        {result && problem.kind === 'network-address' ? (
          <AndBitGrid host={problem.givenCidr.split('/')[0] ?? '0.0.0.0'} prefix={facts.prefix} />
        ) : null}

        {result && (
          <SubnetVisual
            facts={facts}
            {...(problem.probeHost ? { probeIp: problem.probeHost } : {})}
          />
        )}
      </div>
    </DrillFrame>
  );
}

function SkillList({
  testid,
  label,
  accent,
  kinds,
}: {
  testid: string;
  label: string;
  accent: string;
  kinds: readonly SubnetProblem['kind'][];
}) {
  const { t } = useI18n();
  if (kinds.length === 0) return null;
  return (
    <div data-testid={testid}>
      <div style={{ color: accent, fontWeight: 700, fontSize: 13, marginBottom: 6 }}>{label}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {kinds.map((kind) => (
          <span
            key={kind}
            style={{
              padding: '3px 10px',
              borderRadius: 'var(--netlab-radius-pill)',
              border: `1px solid color-mix(in srgb, ${accent} 40%, var(--netlab-learning-surface-border))`,
              color: 'var(--netlab-text-primary)',
              fontSize: 12,
            }}
          >
            {t(subnetKindLabelKey(kind))}
          </span>
        ))}
      </div>
    </div>
  );
}
