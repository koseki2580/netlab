/**
 * The predict → send → watch → verdict flow of the tunnel and label lessons
 * (REQ-640 to REQ-642): one or two questions, a send that waits for every
 * answer, and a verdict that waits for the packet to stop on the diagram.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PacketStructureViewer } from '../../src/components/simulation/PacketStructureViewer';
import { useSimulation } from '../../src/simulation/SimulationContext';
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

export interface PredictQuestion {
  readonly id: string;
  readonly question: Bilingual;
  readonly options: readonly { readonly id: string; readonly label: Bilingual }[];
  /** What the simulator did; undefined until a packet has been sent. */
  readonly answer: string | undefined;
}

export function PredictAndSend({
  prefix,
  questions,
  sendLabel,
  sendingLabel = { en: 'Sending…', ja: '送信中…' },
  onSend,
  onAgain,
  revealed,
  sending,
  why,
  judged = true,
}: {
  /** Test ids: `<prefix>-guess-<question>-<option>`, `-send`, `-verdict`, `-again`. */
  prefix: string;
  questions: readonly PredictQuestion[];
  sendLabel: Bilingual;
  sendingLabel?: Bilingual;
  onSend: () => void;
  /** Clear the run, so the same network can be predicted again. */
  onAgain: () => void;
  /** The packet has been sent and has stopped. */
  revealed: boolean;
  /** The packet has been sent and is still moving. */
  sending: boolean;
  why: Bilingual | undefined;
  /** Whether `why` is about the question asked, not about something done after it. */
  judged?: boolean;
}) {
  const t = useT();
  const [guesses, setGuesses] = useState<Readonly<Record<string, string>>>({});
  const ready = questions.every((question) => guesses[question.id] !== undefined);
  const right = questions.filter((question) => guesses[question.id] === question.answer).length;
  const verdict = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (revealed) verdict.current?.scrollIntoView?.({ block: 'nearest' });
  }, [revealed]);

  return (
    <div style={LESSON_CARD} data-testid={`${prefix}-predict`}>
      <div style={LESSON_LABEL}>{t('Predict first', 'まず予想')}</div>
      {questions.map((question) => (
        <div key={question.id} style={{ marginBottom: 10 }}>
          <p style={{ margin: '0 0 6px', fontWeight: 700, lineHeight: 1.6 }}>
            {t(question.question.en, question.question.ja)}
          </p>
          <div
            role="radiogroup"
            aria-label={t(question.question.en, question.question.ja)}
            style={{ display: 'grid', gap: 6 }}
          >
            {question.options.map((option) => (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={guesses[question.id] === option.id}
                data-testid={`${prefix}-guess-${question.id}-${option.id}`}
                disabled={revealed || sending}
                onClick={() => setGuesses((now) => ({ ...now, [question.id]: option.id }))}
                style={{ ...lessonChoice(guesses[question.id] === option.id), textAlign: 'left' }}
              >
                {predictionMark(option.id, guesses[question.id], question.answer, revealed)}
                {t(option.label.en, option.label.ja)}
              </button>
            ))}
          </div>
        </div>
      ))}
      <LessonPinned>
        {revealed ? (
          <button
            type="button"
            data-testid={`${prefix}-again`}
            style={LESSON_TEAL_BUTTON}
            onClick={() => {
              setGuesses({});
              onAgain();
            }}
          >
            {t('Predict again', 'もう一度予想する')}
          </button>
        ) : (
          <button
            type="button"
            data-testid={`${prefix}-send`}
            disabled={!ready || sending}
            style={ready && !sending ? LESSON_TEAL_BUTTON : LESSON_TEAL_BUTTON_DISABLED}
            onClick={onSend}
          >
            {sending
              ? t(sendingLabel.en, sendingLabel.ja)
              : ready
                ? t(sendLabel.en, sendLabel.ja)
                : t('Predict first', '先に予想を選んでください')}
          </button>
        )}
      </LessonPinned>
      {revealed && why ? (
        <div
          ref={verdict}
          role="status"
          data-testid={`${prefix}-verdict`}
          data-right={String(right === questions.length)}
          style={{ marginTop: 10, lineHeight: 1.7 }}
        >
          {judged ? (
            <strong>
              {right === questions.length
                ? t('As you predicted. ', '予想どおりです。')
                : t('Not what you predicted. ', '予想とちがいました。')}
            </strong>
          ) : null}
          {t(why.en, why.ja)}
        </div>
      ) : null}
    </div>
  );
}

/**
 * The bytes of the packet at the places the lesson is about, chosen by the
 * learner after the verdict: choosing one moves the packet there on the diagram.
 */
export function PacketBytes({
  testId,
  places,
}: {
  testId: string;
  places: readonly {
    readonly id: string;
    readonly label: Bilingual;
    readonly step: number | undefined;
  }[];
}) {
  const t = useT();
  const { engine } = useSimulation();
  const [shown, setShown] = useState<string | null>(null);
  return (
    <div style={LESSON_CARD}>
      <div style={LESSON_LABEL}>{t('Read the packet’s bytes', 'パケットのバイト列を読む')}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {places.map(({ id, label, step }) =>
          step === undefined ? null : (
            <button
              key={id}
              type="button"
              aria-pressed={shown === id}
              data-testid={`${testId}-${id}`}
              style={lessonChoice(shown === id)}
              onClick={() => {
                engine.selectHop(step);
                setShown(id);
              }}
            >
              {shown === id ? '✓ ' : ''}
              {t(label.en, label.ja)}
            </button>
          ),
        )}
      </div>
      {shown === null ? null : (
        <div data-testid={testId} style={{ marginTop: 8 }}>
          <PacketStructureViewer />
        </div>
      )}
    </div>
  );
}

/** A card of plain explanation. */
export function LessonText({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div
      {...(testId ? { 'data-testid': testId } : {})}
      style={{ ...LESSON_CARD, fontSize: 13, lineHeight: 1.7 }}
    >
      {children}
    </div>
  );
}
