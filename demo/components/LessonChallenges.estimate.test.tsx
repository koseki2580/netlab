/* @vitest-environment jsdom */
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { GalleryLocaleProvider } from '../localeContext';
import { LessonChallenges, type Challenge } from './LessonChallenges';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * TC-2626..TC-2628 — a find-the-value challenge asks for an estimate first
 * (REQ-450): the controls do not count until one is locked in; once reached,
 * the estimate is shown against the model's value, with the gap explained when
 * it is outside the tolerance; reset forgets estimates too.
 */
const LESSON = 'estimate-lesson';

function Harness() {
  const [value, setValue] = useState(0);
  const challenges: Challenge[] = [
    {
      id: 'five',
      goal: {
        en: 'Find the smallest value that reaches 5.',
        ja: '5 に届く最小の値を見つけてください。',
      },
      hint: { en: 'Count up.', ja: '数えます。' },
      reached: value === 5,
      why: { en: 'Five is the first that reaches.', ja: '5 が最初に届きます。' },
      estimate: {
        unit: { en: 'steps', ja: 'ステップ' },
        value: 5,
        tolerance: 1,
        gap: { en: 'Each step adds one.', ja: '1 ステップで 1 増えます。' },
        question: { en: 'How many presses reach 5?', ja: '何回押せば 5 に届く？' },
        gapLow: { en: 'Too few: count from zero.', ja: '少なすぎます。0 から数えます。' },
      },
    },
  ];
  return (
    <GalleryLocaleProvider locale="en">
      <button type="button" data-testid="plus" onClick={() => setValue((v) => v + 1)}>
        +
      </button>
      <LessonChallenges lessonId={LESSON} challenges={challenges} />
    </GalleryLocaleProvider>
  );
}

describe('estimate before the sweep (REQ-450)', () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  afterEach(() => {
    act(() => root?.unmount());
    container?.remove();
    window.localStorage.removeItem(`netlab-challenges-${LESSON}`);
    window.localStorage.removeItem(`netlab-challenge-estimates-${LESSON}`);
  });
  function mount() {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root!.render(<Harness />));
  }
  const q = (id: string) => container!.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const click = (id: string) => act(() => q(id)!.click());
  const type = (id: string, text: string) =>
    act(() => {
      const input = q(id) as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input, text);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  const reach = () => {
    for (let i = 0; i < 5; i += 1) click('plus');
  };

  it('TC-2626: the controls do not count before an estimate', () => {
    mount();
    reach();
    expect(q('challenge-five')!.dataset.reached).toBe('false');
    expect(q('challenge-five-estimate-first')).not.toBeNull();
    expect(q('challenges-count')!.dataset.reached).toBe('0');
  });

  it('TC-2627: after an estimate, reaching shows it against the value, and a far one gets the gap', () => {
    mount();
    expect((q('challenge-five-estimate-set') as HTMLButtonElement).disabled).toBe(true);
    type('challenge-five-estimate-input', '9');
    click('challenge-five-estimate-set');
    expect(q('challenge-five-estimate')!.textContent).toContain('9 steps');
    reach();
    expect(q('challenge-five')!.dataset.reached).toBe('true');
    const result = q('challenge-five-estimate-result')!;
    expect(result.dataset.close).toBe('false');
    expect(result.textContent).toContain('Your estimate: 9 steps. The model: 5 steps.');
    expect(result.textContent).toContain('Each step adds one.');
  });

  it('TC-2802: the estimate box says what number it wants', () => {
    mount();
    expect(q('challenge-five-estimate-question')!.textContent).toBe('How many presses reach 5?');
  });

  it('TC-2803: the gap explanation fits the direction of the miss', () => {
    mount();
    type('challenge-five-estimate-input', '2');
    click('challenge-five-estimate-set');
    reach();
    // Too low: the low-side explanation, not the general one.
    expect(q('challenge-five-estimate-result')!.textContent).toContain('Too few: count from zero.');
    expect(q('challenge-five-estimate-result')!.textContent).not.toContain('Each step adds one.');
  });

  it('TC-2628: a close estimate is called close; estimates survive a reload and reset clears them', () => {
    mount();
    type('challenge-five-estimate-input', '4');
    click('challenge-five-estimate-set');
    reach();
    expect(q('challenge-five-estimate-result')!.dataset.close).toBe('true');
    act(() => root!.unmount());
    container!.remove();
    mount();
    expect(q('challenge-five-estimate-result')!.textContent).toContain('Your estimate: 4 steps.');
    click('challenges-reset');
    expect(window.localStorage.getItem(`netlab-challenge-estimates-${LESSON}`)).toBeNull();
    expect(q('challenge-five-estimate-input')).not.toBeNull();
  });
});
