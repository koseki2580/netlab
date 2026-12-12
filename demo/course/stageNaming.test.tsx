/* @vitest-environment jsdom */

import { afterEach, describe, expect, it } from 'vitest';
import { ExerciseHubBody } from '../exercises/ExerciseHub';
import { exercisePool } from '../exercises/exerciseSource';
import { EXERCISE_LEVELS } from '../exercises/store/estimate';
import { render, testStore, type Screen } from '../exercises/ui/testSupport';
import { EXAM_LEVELS } from './examLevels';
import { PathBody } from './PathPage';
import { examStageName } from './stages';
import { examVerdict } from './examVerdict';

/**
 * TC-3497 — one word per thing (REQ-624): the learning path and its tests say
 * ステージ / Stage, and only the hands-on exercises say レベル / Level.
 */
let screen: Screen | null = null;
afterEach(() => {
  screen?.unmount();
  screen = null;
});

describe('stage and level names (TC-3497)', () => {
  it('names a test by its stage', () => {
    expect(examStageName(5)).toEqual({ en: 'Stage 1 test', ja: 'ステージ 1 のテスト' });
    expect(examStageName(4).ja).toBe('ステージ 6 のテスト 2');
    for (const level of EXAM_LEVELS) {
      expect(level.title.ja, level.title.ja).not.toMatch(/Level|レベル/);
      expect(level.title.en, level.title.en).toMatch(/^Stage \d/);
    }
  });

  it('the path page in Japanese says ステージ and never Level', () => {
    screen = render(<PathBody store={testStore()} />);
    const text = screen.container.textContent ?? '';
    expect(text).toContain('ステージ 1・準備');
    expect(text).toContain('ステージ 2・LAN');
    expect(text).not.toMatch(/Level/);
    // The exercises a stage asks for keep their own word.
    expect(text).toContain('実習問題 レベル 1');
  });

  it('a full-marks verdict speaks of the test, not a level', () => {
    const verdict = examVerdict({ score: 10, passMark: 7, level: 6 });
    expect(JSON.stringify(verdict)).not.toMatch(/level|レベル/i);
  });

  it('the exercises hub lists only levels that have exercises, and counts them', () => {
    const offered = EXERCISE_LEVELS.filter((level) => exercisePool(level).length > 0);
    expect(offered.length).toBeLessThan(EXERCISE_LEVELS.length);
    screen = render(<ExerciseHubBody store={testStore()} />);
    for (const level of EXERCISE_LEVELS) {
      expect(screen.find(`exercises-level-${level}`) !== null, `level ${level}`).toBe(
        offered.includes(level),
      );
    }
    expect(screen.find('exercises-empty-4')).toBeNull();
    expect(screen.get('exercises-path-link').textContent).toContain('7 つのステージ');
  });
});
