/* @vitest-environment jsdom */
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { GalleryLocaleProvider } from '../localeContext';
import { RuleBreak } from './RuleBreak';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * TC-2776..TC-2778 — "what if a rule broke?" (REQ-451): the switch waits for a
 * prediction; turning the rule off shows both results, marks the prediction and
 * says what the rule protects; turning it on again restores the lesson.
 */
function Harness() {
  const [broken, setBroken] = useState(false);
  // A stand-in model: the rule caps a counter at 3; without it the counter runs to 9.
  const value = broken ? 9 : 3;
  return (
    <GalleryLocaleProvider locale="en">
      <output data-testid="model">{value}</output>
      <div data-testid="changed-view">view</div>
      <RuleBreak
        id="cap"
        rule={{ en: 'The counter stops at 3.', ja: 'カウンタは 3 で止まります。' }}
        question={{ en: 'Without it, what happens?', ja: 'なければ？' }}
        options={[
          { id: 'same', label: { en: 'Nothing changes', ja: '変わらない' } },
          { id: 'runs', label: { en: 'It runs on to 9', ja: '9 まで進む' } },
        ]}
        answer="runs"
        broken={broken}
        onBreak={setBroken}
        withRule={{ en: 'It stays at 3.', ja: '3 のまま。' }}
        withoutRule={{ en: `It reaches ${value}.`, ja: `${value} まで。` }}
        protects={{ en: 'The cap keeps it small.', ja: '上限が小さく保ちます。' }}
        showTestId="changed-view"
      />
    </GalleryLocaleProvider>
  );
}

describe('rule break (REQ-451)', () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  afterEach(() => {
    act(() => root?.unmount());
    container?.remove();
  });
  function mount() {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root!.render(<Harness />));
  }
  const q = (id: string) => container!.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const click = (id: string) => act(() => q(id)!.click());

  it('TC-2776: the switch waits for a prediction', () => {
    mount();
    expect((q('rulebreak-cap-toggle') as HTMLButtonElement).disabled).toBe(true);
    expect(q('rulebreak-cap-result')).toBeNull();
    click('rulebreak-cap-guess-same');
    expect((q('rulebreak-cap-toggle') as HTMLButtonElement).disabled).toBe(false);
  });

  it('TC-2777: turning the rule off shows both results, marks the prediction and explains the rule', () => {
    mount();
    click('rulebreak-cap-guess-same');
    click('rulebreak-cap-toggle');
    expect(q('model')!.textContent).toBe('9');
    expect(q('rulebreak-cap-result')!.dataset.right).toBe('false');
    expect(q('rulebreak-cap-with')!.textContent).toContain('It stays at 3.');
    expect(q('rulebreak-cap-without')!.textContent).toContain('It reaches 9.');
    expect(q('rulebreak-cap-protects')!.textContent).toBe('The cap keeps it small.');
    expect(q('rulebreak-cap-guess-runs')!.textContent).toContain('✓');
    expect(q('rulebreak-cap-guess-same')!.textContent).toContain('✗');
  });

  it('TC-2804: turning the rule off brings the changed view on screen and offers a jump back to it', () => {
    mount();
    let scrolled = 0;
    const view = q('changed-view')!;
    view.scrollIntoView = () => {
      scrolled += 1;
    };
    click('rulebreak-cap-guess-runs');
    click('rulebreak-cap-toggle');
    expect(scrolled).toBe(1);
    click('rulebreak-cap-show');
    expect(scrolled).toBe(2);
  });

  it('TC-2778: turning the rule on again restores the lesson', () => {
    mount();
    click('rulebreak-cap-guess-runs');
    click('rulebreak-cap-toggle');
    expect(q('rulebreak-cap-result')!.dataset.right).toBe('true');
    click('rulebreak-cap-toggle');
    expect(q('model')!.textContent).toBe('3');
    expect(q('rulebreak-cap-result')).toBeNull();
  });
});
