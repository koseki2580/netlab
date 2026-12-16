/**
 * One question before a run, and its verdict after it (REQ-650, REQ-652,
 * REQ-653, REQ-655): the run waits for an answer, the choices lock while it
 * plays, and the verdict shows once the lesson says the run has stopped.
 */
import { useEffect, useRef, useState } from 'react';
import type { Bilingual } from '../components/LessonChallenges';
import { LessonPinned } from '../components/LessonPanel';
import {
  LESSON_CARD,
  LESSON_LABEL,
  LESSON_TEAL_BUTTON,
  LESSON_TEAL_BUTTON_DISABLED,
  lessonChoice,
  predictionMark,
} from '../components/lessonStyles';
import { useT } from '../localeContext';

export type RunPhase = 'ready' | 'running' | 'done';

export interface GateOption {
  readonly id: string;
  readonly label: Bilingual;
}

export function PredictGate({
  prefix,
  runTestId = `${prefix}-run`,
  question,
  options,
  answer,
  phase,
  runLabel,
  busyLabel = { en: 'Sending…', ja: '送信中…' },
  why,
  onRun,
  onAgain,
}: {
  /** Test ids: `<prefix>-guess-<option>`, `-verdict`, `-again`. */
  prefix: string;
  runTestId?: string;
  question: Bilingual;
  options: readonly GateOption[];
  /** What the simulator did; only read once `phase` is `done`. */
  answer: string | undefined;
  phase: RunPhase;
  runLabel: Bilingual;
  busyLabel?: Bilingual;
  why: Bilingual | undefined;
  onRun: () => void;
  onAgain: () => void;
}) {
  const t = useT();
  const [guess, setGuess] = useState<string | null>(null);
  const verdict = useRef<HTMLDivElement>(null);
  const done = phase === 'done';
  const canRun = phase === 'ready' && guess !== null;
  const right = guess === answer;
  useEffect(() => {
    if (done) verdict.current?.scrollIntoView?.({ block: 'nearest' });
  }, [done]);

  return (
    <div style={LESSON_CARD} data-testid={`${prefix}-predict`}>
      <div style={LESSON_LABEL}>{t('Predict first', 'まず予想')}</div>
      <p style={{ margin: '0 0 6px', fontSize: 14, fontWeight: 700, lineHeight: 1.6 }}>
        {t(question.en, question.ja)}
      </p>
      <div
        role="radiogroup"
        aria-label={t(question.en, question.ja)}
        style={{ display: 'grid', gap: 6, marginBottom: 10 }}
      >
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={guess === option.id}
            data-testid={`${prefix}-guess-${option.id}`}
            disabled={phase !== 'ready'}
            onClick={() => setGuess(option.id)}
            style={{ ...lessonChoice(guess === option.id), textAlign: 'left' }}
          >
            {predictionMark(option.id, guess, answer, done)}
            {t(option.label.en, option.label.ja)}
          </button>
        ))}
      </div>
      <LessonPinned>
        {done ? (
          <button
            type="button"
            data-testid={`${prefix}-again`}
            style={LESSON_TEAL_BUTTON}
            onClick={() => {
              setGuess(null);
              onAgain();
            }}
          >
            {t('Predict again', 'もう一度予想する')}
          </button>
        ) : (
          <button
            type="button"
            data-testid={runTestId}
            disabled={!canRun}
            style={canRun ? LESSON_TEAL_BUTTON : LESSON_TEAL_BUTTON_DISABLED}
            onClick={onRun}
          >
            {phase === 'running'
              ? t(busyLabel.en, busyLabel.ja)
              : canRun
                ? t(runLabel.en, runLabel.ja)
                : t('Predict first', '先に予想を選んでください')}
          </button>
        )}
      </LessonPinned>
      {done && why ? (
        <div
          ref={verdict}
          role="status"
          data-testid={`${prefix}-verdict`}
          data-right={String(right)}
          style={{ marginTop: 10, fontSize: 13, lineHeight: 1.7 }}
        >
          <strong>
            {right
              ? t('As you predicted. ', '予想どおりです。')
              : t('Not what you predicted. ', '予想とちがいました。')}
          </strong>
          {t(why.en, why.ja)}
        </div>
      ) : null}
    </div>
  );
}
