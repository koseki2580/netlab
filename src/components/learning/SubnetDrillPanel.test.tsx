/* @vitest-environment jsdom */

import { StrictMode, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SubnetDrillPanel } from './SubnetDrillPanel';
import { AndBitGrid } from './AndBitGrid';
import { DEFAULT_SESSION_LENGTH, expectedAnswer, generateProblem } from '../../learning/subnetting';
import { I18nProvider } from '../../i18n';
import {
  createMemoryProgressStorage,
  parseProgressJson,
  ProgressProvider,
  progressStorageKey,
} from '../../progress';

const actEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };

const SEED = 12345;

let container: HTMLDivElement | null = null;
let root: Root | null = null;

beforeEach(() => {
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  if (root) {
    act(() => root?.unmount());
    root = null;
  }
  container?.remove();
  container = null;
});

function testid(id: string) {
  return container?.querySelector(`[data-testid="${id}"]`) ?? null;
}

function type(value: string) {
  const input = testid('subnet-drill-input') as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  act(() => input.dispatchEvent(new Event('input', { bubbles: true })));
}

function click(id: string) {
  const el = testid(id) as HTMLElement;
  act(() => el.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 })));
}

/** Answer the current question with the given strategy, then advance. */
function answerCurrent(index: number, mode: 'correct' | 'wrong') {
  const problem = generateProblem(SEED, index);
  const expected = expectedAnswer(problem).expected;
  if (problem.kind === 'contains-host') {
    // Membership is answered with a button (REQ-621).
    const right = expected === 'yes' ? 'subnet-drill-yes' : 'subnet-drill-no';
    const wrong = expected === 'yes' ? 'subnet-drill-no' : 'subnet-drill-yes';
    click(mode === 'correct' ? right : wrong);
  } else {
    type(mode === 'correct' ? expected : 'xx');
    click('subnet-drill-check');
  }
  click('subnet-drill-advance');
}

describe('SubnetDrillPanel session', () => {
  it('gives a mask as the example when the question asks for a mask', () => {
    const seed = [...Array(200).keys()].find((n) => generateProblem(n, 0).kind === 'subnet-mask')!;
    act(() => root?.render(<SubnetDrillPanel seed={seed} />));
    const input = testid('subnet-drill-input') as HTMLInputElement;
    expect(input.placeholder).toBe('e.g. 255.255.255.0');
  });

  it('shows the first problem and session progress', () => {
    act(() => root?.render(<SubnetDrillPanel seed={SEED} />));
    expect(testid('subnet-drill-prompt')?.textContent).toBe(generateProblem(SEED, 0).prompt);
    expect(testid('subnet-drill-progress')?.textContent).toContain(`1 / ${DEFAULT_SESSION_LENGTH}`);
  });

  it('grades a correct answer then advances to the next question', () => {
    act(() => root?.render(<SubnetDrillPanel seed={SEED} />));
    type(expectedAnswer(generateProblem(SEED, 0)).expected);
    click('subnet-drill-check');
    expect(testid('subnet-drill-correct')).not.toBeNull();

    click('subnet-drill-advance');
    expect(testid('subnet-drill-prompt')?.textContent).toBe(generateProblem(SEED, 1).prompt);
    expect(testid('subnet-drill-progress')?.textContent).toContain(`2 / ${DEFAULT_SESSION_LENGTH}`);
    expect(testid('subnet-drill-correct')).toBeNull();
  });

  it('reveals the canonical answer for a wrong answer', () => {
    act(() => root?.render(<SubnetDrillPanel seed={SEED} />));
    type('definitely-wrong');
    click('subnet-drill-check');
    const feedback = testid('subnet-drill-incorrect');
    expect(feedback?.textContent).toContain(expectedAnswer(generateProblem(SEED, 0)).expected);
  });

  it('ends with a perfect-score summary and restarts on Practice again', () => {
    act(() => root?.render(<SubnetDrillPanel seed={SEED} />));
    for (let i = 0; i < DEFAULT_SESSION_LENGTH; i += 1) answerCurrent(i, 'correct');

    expect(testid('subnet-drill-summary')).not.toBeNull();
    expect(testid('subnet-drill-score')?.textContent).toContain(
      `${DEFAULT_SESSION_LENGTH} / ${DEFAULT_SESSION_LENGTH}`,
    );
    expect(testid('subnet-drill-mastered')).not.toBeNull();
    expect(testid('subnet-drill-review')).toBeNull();
    // Focus moves to the results heading rather than being stranded at <body>.
    expect(container?.querySelector('[data-testid="subnet-drill-summary"] h2')).toBe(
      document.activeElement,
    );

    click('subnet-drill-restart');
    expect(testid('subnet-drill-summary')).toBeNull();
    expect(testid('subnet-drill-progress')?.textContent).toContain(`1 / ${DEFAULT_SESSION_LENGTH}`);
  });

  it('shows a concept primer and does not steal focus on initial load', () => {
    act(() => root?.render(<SubnetDrillPanel seed={SEED} />));
    expect(testid('subnet-drill-concept')).not.toBeNull();
    expect(document.activeElement).not.toBe(testid('subnet-drill-input'));
  });

  it('opens the primer with the plain /24 rule, then /16, and only then the bit-level detail', () => {
    act(() =>
      root?.render(
        <I18nProvider locale="ja">
          <SubnetDrillPanel seed={SEED} />
        </I18nProvider>,
      ),
    );
    const body = testid('subnet-drill-primer-body');
    const lines = Array.from(body?.children ?? []);
    expect(lines[0]?.getAttribute('data-testid')).toBe('subnet-drill-primer-rule');
    expect(lines[0]?.textContent).toContain(
      '/24（マスク 255.255.255.0）なら最初の 3 つの数がネットワーク',
    );
    expect(lines[0]?.textContent).toContain('ネットワークの部分が同じなら同じネットワーク');
    expect(lines[1]?.textContent).toContain('/16');
    const bits = testid('subnet-drill-primer-bits');
    expect(bits?.textContent).toContain('2^(ホストビット数) − 2');
    expect(lines.indexOf(bits as Element)).toBeGreaterThan(1);
  });

  it('keeps the same order in English', () => {
    act(() => root?.render(<SubnetDrillPanel seed={SEED} />));
    expect(testid('subnet-drill-primer-rule')?.textContent).toContain(
      'With /24 (mask 255.255.255.0)',
    );
    expect(testid('subnet-drill-primer-bits')?.textContent).toContain('2^(host bits) − 2');
  });

  it('still does not steal focus under StrictMode (effects run twice)', () => {
    // The demo mounts in StrictMode, where the mount effect is replayed. A boolean
    // "have we mounted" guard survives that replay and focuses on first render,
    // dropping a screen-reader user straight into the input past the primer.
    act(() =>
      root?.render(
        <StrictMode>
          <SubnetDrillPanel seed={SEED} />
        </StrictMode>,
      ),
    );
    expect(document.activeElement).not.toBe(testid('subnet-drill-input'));
  });

  it('moves focus to the input after advancing so keyboard/SR users continue smoothly', () => {
    act(() => root?.render(<SubnetDrillPanel seed={SEED} />));
    type(expectedAnswer(generateProblem(SEED, 0)).expected);
    click('subnet-drill-check');
    click('subnet-drill-advance');
    // The next question's first control: its field, or 「はい」 for a membership question.
    expect(document.activeElement).toBe(testid('subnet-drill-input') ?? testid('subnet-drill-yes'));
  });

  it('lists missed skills under review when answers are wrong', () => {
    act(() => root?.render(<SubnetDrillPanel seed={SEED} />));
    for (let i = 0; i < DEFAULT_SESSION_LENGTH; i += 1) answerCurrent(i, 'wrong');

    expect(testid('subnet-drill-score')?.textContent).toContain(`0 / ${DEFAULT_SESSION_LENGTH}`);
    expect(testid('subnet-drill-review')).not.toBeNull();
    expect(testid('subnet-drill-mastered')).toBeNull();
  });

  it('shows the subnet visually after an answer — block, host range, and labels', () => {
    act(() => root?.render(<SubnetDrillPanel seed={SEED} />));
    expect(testid('subnet-visual')).toBeNull(); // not before answering

    type('whatever');
    click('subnet-drill-check');

    expect(testid('subnet-visual')).not.toBeNull();
    expect(testid('subnet-visual-block')).not.toBeNull();
    expect(testid('subnet-visual-network')?.textContent).toContain('network ');
    expect(testid('subnet-visual-broadcast')?.textContent).toContain('broadcast ');
  });

  it('renders Japanese when mounted inside an I18nProvider with locale ja', () => {
    act(() =>
      root?.render(
        <I18nProvider locale="ja">
          <SubnetDrillPanel seed={SEED} />
        </I18nProvider>,
      ),
    );
    expect(container?.textContent).toContain('サブネット計算の練習');
    expect(testid('subnet-drill-prompt')?.textContent).not.toBe(generateProblem(SEED, 0).prompt);

    type('whatever');
    click('subnet-drill-check');
    expect(testid('subnet-drill-incorrect')?.textContent).toContain('不正解');
  });

  it('records a drill completion with the score in learner progress', () => {
    const storage = createMemoryProgressStorage();
    act(() =>
      root?.render(
        <ProgressProvider learnerId="learner-1" storage={storage}>
          <SubnetDrillPanel seed={SEED} />
        </ProgressProvider>,
      ),
    );
    for (let i = 0; i < DEFAULT_SESSION_LENGTH; i += 1) answerCurrent(i, 'correct');

    const raw = storage.get(progressStorageKey('learner-1'));
    expect(raw.ok).toBe(true);
    const parsed = parseProgressJson(raw.ok ? (raw.value ?? '') : '');
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      const completion = parsed.progress.completions.find((entry) => entry.id === 'subnet-drill');
      expect(completion?.kind).toBe('drill');
      expect(completion?.score).toEqual({
        passed: DEFAULT_SESSION_LENGTH,
        total: DEFAULT_SESSION_LENGTH,
      });
    }
  });
});

/** The first seed whose first question is of `kind`. */
const seedFor = (kind: string) =>
  [...Array(500).keys()].find((n) => generateProblem(n, 0).kind === kind)!;

// TC-3491: a membership question is answered with Yes / No buttons.
describe('membership questions (TC-3491)', () => {
  for (const [locale, yes, no, answerWord] of [
    ['ja', 'はい', 'いいえ', '答え: '],
    ['en', 'Yes', 'No', 'answer: '],
  ] as const) {
    it(`offers ${yes} / ${no} in ${locale}, with no "(yes/no)" and no text field`, () => {
      const seed = seedFor('contains-host');
      const problem = generateProblem(seed, 0);
      const expected = expectedAnswer(problem).expected;
      act(() =>
        root?.render(
          <I18nProvider locale={locale}>
            <SubnetDrillPanel seed={seed} />
          </I18nProvider>,
        ),
      );
      expect(testid('subnet-drill-prompt')?.textContent).not.toMatch(/yes\/no/i);
      expect(testid('subnet-drill-input')).toBeNull();
      expect(testid('subnet-drill-yes')?.textContent).toBe(yes);
      expect(testid('subnet-drill-no')?.textContent).toBe(no);

      click(expected === 'yes' ? 'subnet-drill-no' : 'subnet-drill-yes');
      const right = expected === 'yes' ? yes : no;
      expect(testid('subnet-drill-incorrect')?.textContent).toContain(`${answerWord}${right}`);
      // The pressed one stays marked, and neither can be pressed again.
      const pressed = testid(expected === 'yes' ? 'subnet-drill-no' : 'subnet-drill-yes');
      expect(pressed?.getAttribute('aria-pressed')).toBe('true');
      expect((pressed as HTMLButtonElement).disabled).toBe(true);
    });
  }
});

// TC-3492: the AND of a network-address question, bit by bit, after the answer.
describe('the AND bit grid (TC-3492)', () => {
  it('is not shown before a network-address question is answered, and is after', () => {
    const seed = seedFor('network-address');
    act(() => root?.render(<SubnetDrillPanel seed={seed} />));
    expect(testid('subnet-and-grid')).toBeNull();
    type('1.2.3.4');
    click('subnet-drill-check');
    expect(testid('subnet-and-grid')).not.toBeNull();
  });

  it('for /13 and second number 63: 00111111 AND 11111000, filled and checked = 00111000 = 56', () => {
    act(() =>
      root?.render(
        <I18nProvider locale="ja">
          <AndBitGrid host="10.63.200.7" prefix={13} />
        </I18nProvider>,
      ),
    );
    expect(testid('subnet-and-host')?.textContent).toContain('63');
    expect(testid('subnet-and-host')?.textContent).toContain('00111111');
    expect(testid('subnet-and-mask')?.textContent).toContain('248');
    expect(testid('subnet-and-mask')?.textContent).toContain('11111000');
    expect(testid('subnet-and-octet')?.textContent).toContain('2 つ目');
    const checkButton = testid('subnet-and-check') as HTMLButtonElement;
    expect(checkButton.disabled).toBe(true);
    expect(testid('subnet-and-result')).toBeNull();

    // The learner's row: 00111001 (the last bit wrong). One press sets 1, two set 0.
    const typed = '00111001';
    [...typed].forEach((bit, index) => {
      click(`subnet-and-cell-${index}`);
      if (bit === '0') click(`subnet-and-cell-${index}`);
    });
    expect(testid('subnet-and-cell-2')?.textContent).toBe('1');
    expect(testid('subnet-and-cell-0')?.textContent).toBe('0');
    expect(checkButton.disabled).toBe(false);
    click('subnet-and-check');

    const marks = [...Array(8).keys()].map((index) =>
      testid(`subnet-and-cell-${index}`)?.getAttribute('data-mark'),
    );
    expect(marks).toEqual(['right', 'right', 'right', 'right', 'right', 'right', 'right', 'wrong']);
    expect(testid('subnet-and-result')?.textContent).toContain('00111000');
    expect(testid('subnet-and-result')?.textContent).toContain('56');
  });
});
