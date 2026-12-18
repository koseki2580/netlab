/* @vitest-environment jsdom */
import { afterFirstDrop } from '../networking/l4s';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AnycastDemo from '../networking/AnycastDemo';
import L4sDemo from '../networking/L4sDemo';
import ModernWifiDemo from '../networking/ModernWifiDemo';
import { LESSON_CARD, LESSON_TEAL_BUTTON_DISABLED, predictionMark } from './lessonStyles';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * TC-2337 — a lesson legend names a line by its style, not by a colour that
 * changes with the theme, and a lesson card is edged with the strong border.
 */
describe('lesson styles (TC-2337)', () => {
  it('edges a lesson card with the strong border token, not a fixed dark hex', () => {
    expect(LESSON_CARD.border).toBe('1px solid var(--netlab-border-strong)');
  });

  it('draws the disabled teal button as a readable 44 px target in secondary text', () => {
    expect(Number(LESSON_TEAL_BUTTON_DISABLED.minHeight)).toBeGreaterThanOrEqual(44);
    expect(LESSON_TEAL_BUTTON_DISABLED.color).toBe('var(--netlab-text-secondary)');
    expect(LESSON_TEAL_BUTTON_DISABLED.background).toBe('var(--netlab-bg-elevated)');
    expect(LESSON_TEAL_BUTTON_DISABLED.opacity).toBeUndefined();
  });
});

describe('lesson legends name a line style, not a theme colour (TC-2337)', () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    container?.remove();
    root = null;
    container = null;
    window.localStorage.removeItem('netlab-locale');
    vi.unstubAllGlobals();
  });

  /** The Wi-Fi lesson sends a packet first; with reduced motion it lands at once. */
  function reduceMotion(): void {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('reduce'),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
    }));
  }

  /** Render a lesson in `locale`, choose its first prediction and reveal the answer. */
  function revealed(
    Lesson: () => JSX.Element,
    prefix: string,
    locale: 'en' | 'ja',
    revealId = `${prefix}-reveal-button`,
  ): string {
    if (locale === 'ja') window.localStorage.setItem('netlab-locale', 'ja');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() =>
      root!.render(
        <MemoryRouter>
          <Lesson />
        </MemoryRouter>,
      ),
    );
    const guess = container.querySelector<HTMLButtonElement>(`[data-testid^="${prefix}-guess-"]`);
    expect(guess).not.toBeNull();
    act(() => guess!.click());
    const reveal = container.querySelector<HTMLButtonElement>(`[data-testid="${revealId}"]`);
    expect(reveal?.disabled).toBe(false);
    act(() => reveal!.click());
    return container.textContent ?? '';
  }

  it('the anycast map legend says thick solid and dashed lines, in English', () => {
    const text = revealed(AnycastDemo, 'any', 'en');
    expect(text).toContain('Thick solid line');
    expect(text).toContain('Thick dashed line');
    expect(text).not.toMatch(/cyan/i);
  });

  it('the anycast map legend says 太い実線 and 太い破線, in Japanese', () => {
    const text = revealed(AnycastDemo, 'any', 'ja');
    expect(text).toContain('太い実線');
    expect(text).toContain('太い破線');
    expect(text).not.toContain('水色');
  });

  it('the Wi-Fi airtime legend names the parts of a bar, not their colours', () => {
    reduceMotion();
    const en = revealed(ModernWifiDemo, 'wifi', 'en', 'wifi-send');
    expect(en).toContain('Left part of each bar: overhead; right part: data.');
    expect(en).not.toMatch(/cyan/i);
  });

  it('the Wi-Fi airtime legend names the parts of a bar in Japanese', () => {
    reduceMotion();
    const ja = revealed(ModernWifiDemo, 'wifi', 'ja', 'wifi-send');
    expect(ja).toContain('各バーの左側はオーバーヘッド、右側はデータです。');
    expect(ja).not.toContain('水色');
  });
});

/**
 * TC-2360 — after a prediction is revealed, a wrong choice is marked ✗ and the
 * right one ✓, as the concept check marks them; before it, the chosen one is ✓.
 */
describe('prediction marks (TC-2360)', () => {
  it('marks only the chosen option before the reveal', () => {
    expect(predictionMark('a', 'a', 'b', false)).toBe('✓ ');
    expect(predictionMark('b', 'a', 'b', false)).toBe('');
    expect(predictionMark('c', 'a', 'b', false)).toBe('');
  });

  it('marks a wrong choice ✗ and the right one ✓ after the reveal', () => {
    expect(predictionMark('a', 'a', 'b', true)).toBe('✗ ');
    expect(predictionMark('b', 'a', 'b', true)).toBe('✓ ');
    expect(predictionMark('c', 'a', 'b', true)).toBe('');
  });

  it('marks a right choice ✓ after the reveal', () => {
    expect(predictionMark('b', 'b', 'b', true)).toBe('✓ ');
    expect(predictionMark('a', 'b', 'b', true)).toBe('');
  });

  it('marks every right option when more than one is right', () => {
    expect(predictionMark('a', 'a', ['b', 'c'], true)).toBe('✗ ');
    expect(predictionMark('b', 'a', ['b', 'c'], true)).toBe('✓ ');
    expect(predictionMark('c', 'a', ['b', 'c'], true)).toBe('✓ ');
  });

  it('marks booleans by value, so a false answer still counts', () => {
    expect(predictionMark(true, true, false, true)).toBe('✗ ');
    expect(predictionMark(false, true, false, true)).toBe('✓ ');
  });

  describe('in the L4S lesson', () => {
    let root: Root | null = null;
    let container: HTMLDivElement | null = null;

    afterEach(() => {
      act(() => root?.unmount());
      container?.remove();
      root = null;
      container = null;
    });

    it('shows ✗ on a wrong prediction and ✓ on the right one once revealed', () => {
      container = document.createElement('div');
      document.body.appendChild(container);
      root = createRoot(container);
      act(() =>
        root!.render(
          <MemoryRouter>
            <L4sDemo />
          </MemoryRouter>,
        ),
      );
      // The shares offered: the right one (classic TCP after its drop), a full line and a half.
      const right = String(afterFirstDrop('classic-shallow').usedPct);
      const option = (id: string) =>
        container!.querySelector<HTMLButtonElement>(`[data-testid="l4s-guess-${id}"]`)!;
      act(() => option('100').click());
      expect(option('100').textContent).toMatch(/^✓ /);
      act(() =>
        container!.querySelector<HTMLButtonElement>('[data-testid="l4s-reveal-button"]')!.click(),
      );
      expect(option('100').textContent).toMatch(/^✗ /);
      expect(option('100').getAttribute('aria-checked')).toBe('true');
      expect(option(right).textContent).toMatch(/^✓ /);
      expect(option('50').textContent).not.toMatch(/^[✓✗]/);
    });
  });
});
