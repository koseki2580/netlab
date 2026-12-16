/**
 * One question of the Dynamic Routing lesson (REQ-630): the situation, the
 * prediction, the action that makes it happen, and the verdict with its reason.
 */
import { useEffect, useRef } from 'react';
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
import {
  R1_COSTS_TOWARD_R2,
  answerTo,
  r1BgpDecision,
  type Handover,
  type LessonQuestion,
} from './dynamicRoutingLesson';
import type { LessonSetup } from './dynamicRoutingNetwork';

/** What the learner has done with one question so far. */
export interface QuestionProgress {
  readonly cost: number;
  readonly pick: Handover | null;
  /** The action was taken; `path` is the way the packet went, once it has stopped. */
  readonly acted: boolean;
  readonly path: string | null;
}

export function startOf(question: LessonQuestion): QuestionProgress {
  return { cost: question.startCost, pick: null, acted: false, path: null };
}

/** R1's OSPF cost on its link to R2, chosen by the learner. */
export function R1CostSelect({
  value,
  disabled = false,
  onChange,
}: {
  value: number;
  disabled?: boolean;
  onChange: (cost: number) => void;
}) {
  const t = useT();
  return (
    <label style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      {t('R1’s OSPF cost toward R2:', 'R1 の R2 向けの OSPF コスト：')}
      <select
        data-testid="dynamic-r1-cost"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        style={{
          minHeight: 44,
          minWidth: 72,
          fontSize: 16,
          fontFamily: 'monospace',
          background: 'var(--netlab-bg-surface)',
          color: 'var(--netlab-text-primary)',
          border: '1px solid var(--netlab-border-strong)',
          borderRadius: 6,
        }}
      >
        {R1_COSTS_TOWARD_R2.map((cost) => (
          <option key={cost} value={cost}>
            {cost}
          </option>
        ))}
      </select>
    </label>
  );
}

export function QuestionCard({
  question,
  number,
  total,
  progress,
  onChange,
  onAct,
  onNext,
  nextLabel,
}: {
  question: LessonQuestion;
  number: number;
  total: number;
  progress: QuestionProgress;
  onChange: (progress: QuestionProgress) => void;
  onAct: () => void;
  onNext: () => void;
  nextLabel: string;
}) {
  const t = useT();
  const { cost, pick, acted, path } = progress;
  const revealed = path !== null;
  const answer = revealed ? answerTo(question.id, cost) : undefined;
  const ready = pick !== null && !acted;
  const verdict = useRef<HTMLDivElement>(null);
  // Only when it has just come out, not on returning to an answered question.
  const wasRevealed = useRef(revealed);
  useEffect(() => {
    if (revealed && !wasRevealed.current) verdict.current?.scrollIntoView?.({ block: 'nearest' });
    wasRevealed.current = revealed;
  }, [revealed]);
  const why = question.why(cost);

  return (
    <section
      data-testid="dynamic-question"
      data-question={question.id}
      style={{ ...LESSON_CARD, display: 'grid', gap: 10, fontSize: 13, lineHeight: 1.7 }}
    >
      <div style={{ ...LESSON_LABEL, marginBottom: 0 }}>
        {t(`Question ${number} of ${total}`, `質問 ${number} / ${total}`)}
      </div>
      <p style={{ margin: 0 }}>{t(question.scene.en, question.scene.ja)}</p>
      {question.setsCost && (
        <R1CostSelect
          value={cost}
          disabled={acted}
          onChange={(next) => onChange({ ...progress, cost: next })}
        />
      )}
      <div style={{ fontWeight: 700 }}>{t(question.ask.en, question.ask.ja)}</div>
      <div
        role="radiogroup"
        aria-label={t(question.ask.en, question.ask.ja)}
        style={{ display: 'grid', gap: 8 }}
      >
        {question.options.map((option) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={pick === option.id}
            data-testid={`dynamic-pick-${option.id}`}
            disabled={acted}
            onClick={() => onChange({ ...progress, pick: option.id })}
            style={{ ...lessonChoice(pick === option.id), textAlign: 'left' }}
          >
            {predictionMark(option.id, pick, answer, revealed)}
            {t(option.label.en, option.label.ja)}
          </button>
        ))}
      </div>
      <LessonPinned>
        {revealed ? (
          <button
            type="button"
            data-testid="dynamic-next"
            onClick={onNext}
            style={LESSON_TEAL_BUTTON}
          >
            {nextLabel}
          </button>
        ) : (
          <button
            type="button"
            data-testid="dynamic-act"
            disabled={!ready}
            onClick={onAct}
            style={ready ? LESSON_TEAL_BUTTON : LESSON_TEAL_BUTTON_DISABLED}
          >
            {acted
              ? t('Sending…', '送っています…')
              : ready
                ? t(`▶ ${question.action.en}`, `▶ ${question.action.ja}`)
                : t('Predict first', '先に予想を選んでください')}
          </button>
        )}
      </LessonPinned>
      {revealed && (
        <div
          ref={verdict}
          role="status"
          data-testid="dynamic-verdict"
          data-right={String(pick === answer)}
          style={{ display: 'grid', gap: 8 }}
        >
          <strong>
            {pick === answer
              ? t('✓ As you predicted.', '✓ 予想どおりです。')
              : t('✗ Not what you predicted.', '✗ 予想とちがいました。')}{' '}
            {t(`The packet went ${path}.`, `パケットは ${path} と進みました。`)}
          </strong>
          <span data-testid="dynamic-why">{t(why.en, why.ja)}</span>
          {question.protocol === 'bgp' && <BgpStepsTable setup={question.after(cost)} />}
          {question.how && (
            <span data-testid="dynamic-how">
              {t(question.how.en, question.how.ja)}{' '}
              {t(
                'This simulator works out where that ends, not the waiting.',
                'このシミュレータが計算するのは切り替わったあとの姿で、待ち時間は再現しません。',
              )}
            </span>
          )}
          <button
            type="button"
            data-testid="dynamic-again"
            onClick={() => onChange({ ...startOf(question), cost })}
            style={{ ...lessonChoice(false), justifySelf: 'start' }}
          >
            {question.setsCost
              ? t('Try another cost', '別のコストで試す')
              : t('Ask me again', 'もう一度答える')}
          </button>
        </div>
      )}
    </section>
  );
}

type StepId = ReturnType<typeof r1BgpDecision>['steps'][number]['id'];

/** The BGP decision, in the order of RFC 4271 §9.1.1 and §9.1.2.2. */
export function useBgpSteps(): readonly { readonly id: StepId; readonly text: string }[] {
  const t = useT();
  return [
    { id: 'local-pref', text: t('the highest LOCAL_PREF', '最も大きい LOCAL_PREF') },
    { id: 'as-path', text: t('the shortest AS_PATH', '最も短い AS_PATH') },
    {
      id: 'origin',
      text: t(
        'the lowest ORIGIN: IGP, then EGP, then INCOMPLETE',
        '最も小さい ORIGIN（IGP、EGP、INCOMPLETE の順）',
      ),
    },
    {
      id: 'med',
      text: t(
        'the lowest MED, only among routes from the same neighbouring AS',
        '最も小さい MED（同じ隣の AS から来た経路どうしだけ）',
      ),
    },
    {
      id: 'ebgp',
      text: t(
        'a router’s own network, then eBGP, then iBGP',
        '自分のネットワーク、eBGP、iBGP の順',
      ),
    },
    {
      id: 'igp-cost',
      text: t(
        'the lowest IGP cost to the next hop (the nearest exit)',
        '次ホップまでの IGP コストが最も小さいもの（近い出口）',
      ),
    },
    { id: 'identifier', text: t('the lowest BGP Identifier', '最も小さい BGP Identifier') },
    { id: 'peer-address', text: t('the lowest peer address', '最も小さいピアのアドレス') },
  ];
}

const WORDS: Readonly<Record<string, string>> = { igp: 'IGP', ebgp: 'eBGP', ibgp: 'iBGP' };

/** Both routes' values at each step R1 compared, and the steps it never reached. */
function BgpStepsTable({ setup }: { setup: LessonSetup }) {
  const t = useT();
  const steps = useBgpSteps();
  const decision = r1BgpDecision(setup);
  if (decision.candidates.length < 2) return null;
  const cell = { padding: '3px 6px', textAlign: 'left' as const, verticalAlign: 'top' as const };
  return (
    <table
      data-testid="dynamic-bgp-steps"
      style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, lineHeight: 1.5 }}
    >
      <thead>
        <tr>
          <th style={cell}>{t('Compare', '比べるもの')}</th>
          <th style={cell}>R2</th>
          <th style={cell}>R3</th>
          <th style={cell}>{t('Result', '結果')}</th>
        </tr>
      </thead>
      <tbody>
        {steps.map(({ id, text }) => {
          const taken = decision.steps.find((step) => step.id === id);
          const result = !taken ? 'unreached' : taken.remaining.length === 1 ? 'decides' : 'tie';
          const decided = result === 'decides';
          return (
            <tr
              key={id}
              data-testid={`dynamic-bgp-step-${id}`}
              data-result={result}
              style={{
                borderTop: '1px solid var(--netlab-border-subtle)',
                ...(decided
                  ? {
                      fontWeight: 700,
                      background: 'color-mix(in srgb, var(--netlab-accent-green) 16%, transparent)',
                    }
                  : {}),
                ...(taken ? {} : { color: 'var(--netlab-text-muted)' }),
              }}
            >
              <td style={cell}>{text}</td>
              {[0, 1].map((at) => {
                const value = taken?.values[at]?.value;
                return (
                  <td key={at} style={cell}>
                    {value === undefined || value === null ? '–' : (WORDS[value] ?? value)}
                  </td>
                );
              })}
              <td style={{ ...cell, whiteSpace: 'nowrap' }}>
                {!taken
                  ? t('not reached', '比べない')
                  : decided
                    ? t(
                        `✓ ${taken.remaining[0] === taken.values[0]?.nextHop ? 'R2' : 'R3'}`,
                        `✓ ${taken.remaining[0] === taken.values[0]?.nextHop ? 'R2' : 'R3'}`,
                      )
                    : t('same', '同じ')}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
