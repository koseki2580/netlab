import { useState } from 'react';
import { useT } from '../localeContext';
import {
  LESSON_CARD,
  LESSON_LABEL,
  LESSON_TEAL_BUTTON,
  LESSON_TEAL_BUTTON_DISABLED,
  lessonChoice,
  predictionMark,
} from './lessonStyles';
import type { Bilingual } from './LessonChallenges';

export interface RuleBreakOption {
  readonly id: string;
  readonly label: Bilingual;
}

/**
 * "What if a rule broke?" (REQ-451): one named rule of the lesson's mechanism
 * that the learner turns off in the lesson's model, after predicting what goes
 * wrong. The lesson owns `broken` (its model must recompute) and computes the
 * results with and without the rule; this component runs the predict → break →
 * compare → explain flow.
 */
/** Bring the lesson's changed view on screen, after the lesson has re-rendered. */
function showView(testId: string | undefined): void {
  if (!testId) return;
  const find = () => document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  const now = find();
  if (now) {
    now.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    return;
  }
  requestAnimationFrame(() => find()?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }));
}

export function RuleBreak({
  id,
  rule,
  question,
  options,
  answer,
  broken,
  onBreak,
  withRule,
  withoutRule,
  protects,
  showTestId,
}: {
  /** Stable id for test ids: `rulebreak-<id>-…`. */
  id: string;
  /** The rule, stated plainly. */
  rule: Bilingual;
  /** What the learner predicts before turning it off. */
  question: Bilingual;
  options: readonly RuleBreakOption[];
  /** The option the lesson's model says happens with the rule off. */
  answer: string;
  /** Whether the rule is off in the lesson's model now. */
  broken: boolean;
  onBreak: (broken: boolean) => void;
  /** What the model computes with the rule on, and with it off (with numbers). */
  withRule: Bilingual;
  withoutRule: Bilingual;
  /** What the rule protects against, with the model's numbers. */
  protects: Bilingual;
  /**
   * The test id of the lesson's view that the broken rule changes (a chart,
   * a table, a readout): turning the rule off scrolls it on screen, and a
   * button jumps back to it, so the learner sees the change, not only text.
   */
  showTestId?: string;
}) {
  const t = useT();
  const [guess, setGuess] = useState<string | null>(null);
  const prefix = `rulebreak-${id}`;
  return (
    <section
      data-testid={prefix}
      style={LESSON_CARD}
      aria-label={t('What if a rule broke?', 'もし規則が破れたら')}
    >
      <div style={LESSON_LABEL}>{t('What if a rule broke?', 'もし規則が破れたら')}</div>
      <p style={{ margin: '0 0 6px', lineHeight: 1.7 }}>
        <strong>{t('The rule: ', '規則：')}</strong>
        {t(rule.en, rule.ja)}
      </p>
      <p style={{ margin: '0 0 8px', lineHeight: 1.7 }}>{t(question.en, question.ja)}</p>
      <div
        role="radiogroup"
        aria-label={t('Your prediction', '予想')}
        style={{ display: 'grid', gap: 6 }}
      >
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={guess === option.id}
            data-testid={`${prefix}-guess-${option.id}`}
            disabled={broken}
            onClick={() => setGuess(option.id)}
            style={{ ...lessonChoice(guess === option.id), textAlign: 'left' }}
          >
            {predictionMark(option.id, guess, answer, broken)}
            {t(option.label.en, option.label.ja)}
          </button>
        ))}
      </div>
      <button
        type="button"
        data-testid={`${prefix}-toggle`}
        aria-pressed={broken}
        disabled={!broken && guess === null}
        onClick={() => {
          const next = !broken;
          onBreak(next);
          if (next) showView(showTestId);
        }}
        style={{
          ...(broken || guess !== null ? LESSON_TEAL_BUTTON : LESSON_TEAL_BUTTON_DISABLED),
          marginTop: 10,
        }}
      >
        {broken
          ? t('Restore the rule', '規則を元に戻す')
          : guess === null
            ? t('Predict first', '先に予想を選んでください')
            : t('Turn the rule off', 'この規則を外してみる')}
      </button>
      {broken && (
        <div
          data-testid={`${prefix}-result`}
          data-right={String(guess === answer)}
          style={{ marginTop: 10, lineHeight: 1.7 }}
        >
          <p style={{ margin: '0 0 6px' }}>
            <strong>
              {guess === answer
                ? t('As you predicted. ', '予想どおりです。')
                : t('Not what you predicted. ', '予想とちがいました。')}
            </strong>
          </p>
          <p data-testid={`${prefix}-with`} style={{ margin: '0 0 4px' }}>
            <strong>{t('With the rule: ', '規則あり：')}</strong>
            {t(withRule.en, withRule.ja)}
          </p>
          <p data-testid={`${prefix}-without`} style={{ margin: '0 0 4px' }}>
            <strong>{t('Without it: ', '規則なし：')}</strong>
            {t(withoutRule.en, withoutRule.ja)}
          </p>
          <p data-testid={`${prefix}-protects`} style={{ margin: 0 }}>
            {t(protects.en, protects.ja)}
          </p>
          {showTestId && (
            <button
              type="button"
              data-testid={`${prefix}-show`}
              onClick={() => showView(showTestId)}
              style={{ ...lessonChoice(false), width: 'auto', marginTop: 8 }}
            >
              {t('Show what changed', '変わったところを見る')}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
