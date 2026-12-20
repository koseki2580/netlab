/* @vitest-environment jsdom */
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createReviewStore } from '../../src/learning/review';
import {
  createEmptyProgress,
  createMemoryProgressStorage,
  progressStorageKey,
  ProgressProvider,
  type LearnerProgress,
  type SafeProgressStorage,
} from '../../src/progress';
import { TEMPLATES as PACKET_TEMPLATES } from '../packet-lab/templates';
import { ExerciseHubBody } from './ExerciseHub';
import { ExercisePageBody } from './ExercisePage';
import {
  exerciseById,
  exercisePool,
  levelTemplates,
  nextExerciseId,
  templateIdOf,
} from './exerciseSource';
import { LevelPageBody } from './LevelPage';
import { PlacementPageBody } from './PlacementPage';
import { ReportPageBody } from './ReportPage';
import { createAttemptStore, type AttemptStore } from './store/attemptStore';
import { EXERCISE_LEVELS, explain, headline, levelSummary } from './store/estimate';
import { postSet } from './store/studyCycle';
import { attempt, clearingRun, failed, solved, solvedRun } from './store/testSupport';
import { lessonTitle } from './ui/lessonTitle';
import { englishProse, hasJapanese, render, testStore, type Screen } from './ui/testSupport';

vi.mock('./ui/ExerciseDiagram', () => ({
  DiagramLegend: () => null,
  ExerciseDiagram: () => <div data-testid="diagram-stub" />,
}));

let screen: Screen | null = null;
afterEach(() => {
  screen?.unmount();
  screen = null;
});

/** A store holding these attempts (written through import, as a saved file would be). */
function storeWith(attempts: ReturnType<typeof attempt>[], options: { storage?: boolean } = {}) {
  const store = testStore(options);
  store.importJson(JSON.stringify({ version: 1, attempts, cycles: [] }));
  return store;
}

const level1 = levelTemplates(1).map((template) => template.id);
/** A level 2 kind of task whose answer is typed (VLAN numbers). */
const VLAN_ID = 'l2-vlan-separate';

// TC-501
describe('the exercise source', () => {
  it('never gives the template just done twice in a row while another has something unseen', () => {
    const first = nextExerciseId(1, {});
    expect(first).toBeDefined();
    if (level1.length < 2 || !first) return;
    const second = nextExerciseId(1, { avoidTemplateIds: [templateIdOf(first)], seenIds: [first] });
    expect(second).toBeDefined();
    expect(templateIdOf(second ?? first)).not.toBe(templateIdOf(first));
  });
});

describe('the hub', () => {
  // TC-502
  it('shows each level with the store\'s own sentence and a start button; "continue" once begun', () => {
    const attempts = [solved(level1[0] ?? 't', 0, 1), failed(level1[0] ?? 't', 1, 1)];
    screen = render(<ExerciseHubBody store={storeWith(attempts)} />);
    // Only the levels that have exercises are offered (REQ-624).
    for (const level of EXERCISE_LEVELS.filter((entry) => exercisePool(entry).length > 0)) {
      expect(screen.get(`exercises-level-status-${level}`).textContent).toBe(
        explain(levelSummary(attempts, level), 'ja'),
      );
    }
    expect(screen.get('exercises-start-1').textContent).toContain('つづける');
    expect(screen.get('exercises-start-2').textContent).toContain('はじめる');
    expect(screen.get('exercises-start-1').getAttribute('href')).toMatch(/^\/exercises\/do\//);
    expect(screen.get('exercises-placement').getAttribute('href')).toBe('/exercises/placement');
    expect(screen.get('exercises-report').getAttribute('href')).toBe('/exercises/report');
    expect(screen.find('exercises-storage-notice')).toBeNull();
  });

  // TC-594
  it('a level that was only opened still says "start", and the level the learner is at offers the before/after measurement', () => {
    const opened = attempt(level1[0] ?? 't', 0, 1, { outcome: 'abandoned', checkPresses: 0 });
    screen = render(<ExerciseHubBody store={storeWith([opened])} />);
    expect(screen.get('exercises-start-1').textContent).toContain('はじめる');
    expect(screen.get('exercises-level-1').contains(screen.get('exercises-hub-cycle'))).toBe(true);
    expect(screen.get('exercises-hub-cycle').textContent).toContain('勉強の前と後でくらべて');
    expect(screen.get('exercises-hub-cycle-link').getAttribute('href')).toBe('/exercises/level/1');
    expect(screen.container.querySelectorAll('[data-testid="exercises-hub-cycle"]')).toHaveLength(
      1,
    );
  });

  // TC-536, TC-907
  it('the level button does not open the kind of task just done while another kind has one left', () => {
    if (level1.length < 2) return;
    const kind = level1[0] ?? '';
    screen = render(<ExerciseHubBody store={storeWith([solved(kind, 1, 1)])} />);
    const href = decodeURIComponent(screen.get('exercises-start-1').getAttribute('href') ?? '');
    expect(templateIdOf(href.replace('/exercises/do/', ''))).not.toBe(kind);
  });

  // TC-503
  it('says so when the record cannot be saved', () => {
    screen = render(<ExerciseHubBody store={testStore({ storage: false })} />);
    expect(screen.get('exercises-storage-notice').textContent).toContain('保存できません');
  });

  // TC-504
  it('is in one language at a time', () => {
    screen = render(<ExerciseHubBody store={testStore()} />);
    for (const block of screen.container.querySelectorAll('p, h2, h3, a, span')) {
      expect(englishProse(block.textContent ?? ''), block.textContent ?? '').toEqual([]);
    }
    screen.unmount();
    screen = render(<ExerciseHubBody store={testStore({ storage: false })} />, { locale: 'en' });
    expect(hasJapanese(screen.container.textContent ?? '')).toBe(false);
    expect(screen.get('exercises-level-status-1').textContent).toBe(
      explain(levelSummary([], 1), 'en'),
    );
  });
});

describe('a level page', () => {
  const open = (store = testStore()) => {
    screen = render(<LevelPageBody store={store} now={() => 5000} />, {
      path: '/exercises/level/1',
      route: '/exercises/level/:level',
    });
    return { screen, store };
  };

  // TC-505
  it('lists the kinds of task with how many of each are solved, and the weakest with its lesson', () => {
    const [first = 't', second = first] = level1;
    const { screen } = open(
      storeWith([solved(first, 0, 1), solved(first, 1, 1), failed(second, 0, 1)]),
    );
    expect(screen.get('exercises-level-status-1').textContent).toContain('レベル 1');
    expect(screen.get(`exercises-kind-${first}`).getAttribute('data-solved')).toBe('2');
    expect(screen.get('exercises-weakest').textContent).toContain(
      levelTemplates(1).find((template) => template.id === second)?.title.ja,
    );
    expect(screen.get('exercises-recent').querySelectorAll('li')).toHaveLength(3);
  });

  // TC-506
  it('"next exercise" is unseen and not from the template done last', () => {
    const [first = 't'] = level1;
    const { screen } = open(storeWith([solved(first, 0, 1)]));
    const next = decodeURIComponent(
      screen.get('exercises-start-1').getAttribute('href') ?? '',
    ).replace('/exercises/do/', '');
    expect(exercisePool(1)).toContain(next);
    expect(next).not.toBe(`${first}~0`);
    if (level1.length > 1) expect(templateIdOf(next)).not.toBe(first);
  });

  // TC-507
  it('"measure before studying" starts a cycle and opens its first "before" exercise', async () => {
    const { screen, store } = open();
    await screen.click('exercises-cycle-start');
    const [cycle] = store.getState().cycles;
    expect(cycle).toMatchObject({ level: 1, id: 'cycle-1-5000' });
    expect(cycle?.preExerciseIds).toHaveLength(4);
    expect(screen.find('elsewhere')).not.toBeNull();
  });

  // TC-508
  it('after the "before" set it lists lessons for what was not solved, then offers to measure again', async () => {
    const store = testStore();
    const { screen } = open(store);
    await screen.click('exercises-cycle-start');
    screen.unmount();
    const cycle = store.getState().cycles[0]!;
    const meta = (id: string) => ({ ...exerciseById(id, 'ja')!, locale: 'ja' as const });
    for (const id of cycle.preExerciseIds) store.open(meta(id), 'pre', cycle.id);
    const again = open(store).screen;
    expect(again.get('exercises-cycle-before').textContent).toContain('4 問中 0 問');
    expect(
      again.get('exercises-cycle').querySelectorAll('[data-testid^="exercise-lesson-"]').length,
    ).toBeGreaterThan(0);
    expect(decodeURIComponent(again.get('exercises-cycle-again').getAttribute('href') ?? '')).toBe(
      `/exercises/do/${postSet(cycle)[0]}?context=post&cycle=${cycle.id}`,
    );
    await again.click(
      again
        .get('exercises-cycle')
        .querySelector('[data-testid^="exercise-lesson-"]')!
        .getAttribute('data-testid')!,
    );
    expect(store.getState().cycles[0]?.lessonsOpened).toHaveLength(1);
  });
});

// TC-610
describe('where the learner stands at a level, in two short lines', () => {
  const openLevel = (attempts: ReturnType<typeof attempt>[]) => {
    screen = render(<LevelPageBody store={storeWith(attempts)} now={() => 5000} />, {
      path: '/exercises/level/1',
      route: '/exercises/level/:level',
    });
    return screen;
  };

  it('names the kinds of task still open under the short line, and keeps the full rule behind a toggle', () => {
    const view = openLevel(solvedRun(1, 6, 2));
    expect(view.get('exercises-level-headline-1').textContent).toBe(
      'あと 1 問 とけたら、レベル 1 達成です（直近 10 問のうち、いま 6 問）',
    );
    const missing = view.get('exercises-level-missing-1').textContent ?? '';
    expect(missing.startsWith('まだ解けていない種類：「')).toBe(true);
    expect(missing).toContain(levelTemplates(1)[2]?.title.ja ?? 'x');
    expect(missing).toContain('ほか 3 種類');
    const rule = view.get('exercises-level-rule-1') as HTMLDetailsElement;
    expect(rule.open).toBe(false);
    expect(rule.querySelector('summary')?.textContent).toBe('くわしい判定のしかたを見る');
    expect(rule.contains(view.get('exercises-level-status-1'))).toBe(true);
    expect(view.find('exercises-level-next-1')).toBeNull();
  });

  it('TC-3606: says what its stage asks for next once the level is cleared', () => {
    const view = openLevel(clearingRun(1));
    expect(view.get('exercises-level-headline-1').textContent).toBe('レベル 1 達成です');
    const next = view.get('exercises-level-next-1');
    expect(next.textContent).toContain('パケットの問題 レベル 1');
    expect(next.getAttribute('href')).toBe('/exercises/packet/level/1');
    expect(view.find('exercises-level-missing-1')).toBeNull();
  });

  // TC-611
  it('the before/after measurement comes first for a learner who has not begun, under the words of the hub’s link', () => {
    const view = openLevel([]);
    const cycle = view.get('exercises-cycle');
    const level = view.get('exercises-level-1');
    expect(cycle.compareDocumentPosition(level) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(cycle.querySelector('h3')?.textContent).toBe('勉強の前と後でくらべる');
    expect(view.get('exercises-cycle-start').textContent).toBe('勉強の前にはかる');
    view.unmount();
    screen = render(<ExerciseHubBody store={testStore()} />);
    expect(screen.get('exercises-hub-cycle-link').textContent).toBe('勉強の前にはかる');
  });

  // TC-611
  it('and after the level’s own card once the learner is working at the level', () => {
    const view = openLevel(solvedRun(1, 3, 3));
    const cycle = view.get('exercises-cycle');
    const level = view.get('exercises-level-1');
    expect(level.compareDocumentPosition(cycle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('the exercise page', () => {
  // TC-509
  it('opens the exercise named in the address, in the set the address names', () => {
    const store = testStore();
    store.saveCycle({
      id: 'c1',
      level: 2,
      templateIds: [VLAN_ID],
      startedAt: 1,
      preExerciseIds: [`${VLAN_ID}~0`, `${VLAN_ID}~1`],
      lessonsOpened: [],
    });
    screen = render(<ExercisePageBody store={store} />, {
      path: `/exercises/do/${VLAN_ID}~0?context=pre&cycle=c1`,
      route: '/exercises/do/:exerciseId',
    });
    expect(screen.get('exercise-brief').textContent).toContain(
      exerciseById(`${VLAN_ID}~0`, 'ja')?.brief.ja.split('。')[0] ?? '-',
    );
    expect(screen.get('exercise-cycle-progress').textContent).toContain('2 問中 1 問目');
    expect(store.getState().attempts[0]).toMatchObject({ context: 'pre', cycleId: 'c1' });
    expect(screen.find('exercise-skip')).not.toBeNull();
  });

  // TC-600
  it('opens another instance of the same kind of task once the learner has been judged on the one asked for', async () => {
    const kind = level1[0] ?? '';
    const store = storeWith([failed(kind, 0, 1)]);
    screen = render(<ExercisePageBody store={store} />, {
      path: `/exercises/do/${kind}~0`,
      route: '/exercises/do/:exerciseId',
      byLink: true,
    });
    const view = screen;
    await view.until(() => view.find('exercise-panel') !== null);
    const shown = view.get('exercise-panel').getAttribute('data-exercise-id') ?? '';
    expect(shown).not.toBe(`${kind}~0`);
    expect(templateIdOf(shown)).toBe(kind);
    // One visit, one record, and it is of the instance shown.
    expect(store.getState().attempts.map((entry) => entry.exerciseId)).toEqual([
      `${kind}~0`,
      shown,
    ]);
  });

  // TC-1603: a reload or a step back is not opening it again on purpose.
  it('TC-1603: a reload of a judged exercise shows the same problem', async () => {
    const kind = level1[0] ?? '';
    screen = render(<ExercisePageBody store={storeWith([failed(kind, 0, 1)])} />, {
      path: `/exercises/do/${kind}~0`,
      route: '/exercises/do/:exerciseId',
    });
    const view = screen;
    await view.until(() => view.find('exercise-panel') !== null);
    expect(view.get('exercise-panel').getAttribute('data-exercise-id')).toBe(`${kind}~0`);
  });

  // TC-600
  it('opens the exercise asked for when it was only opened before, and in a before/after set whatever was done', async () => {
    const kind = level1[0] ?? '';
    const opened = attempt(kind, 0, 1, { outcome: 'abandoned', checkPresses: 0 });
    screen = render(<ExercisePageBody store={storeWith([opened])} />, {
      path: `/exercises/do/${kind}~0`,
      route: '/exercises/do/:exerciseId',
    });
    expect(screen.get('exercise-panel').getAttribute('data-exercise-id')).toBe(`${kind}~0`);
    screen.unmount();

    const store = storeWith([failed(kind, 0, 1)]);
    store.saveCycle({
      id: 'c1',
      level: 1,
      templateIds: [kind],
      startedAt: 1,
      preExerciseIds: [`${kind}~0`],
      lessonsOpened: [],
    });
    screen = render(<ExercisePageBody store={store} />, {
      path: `/exercises/do/${kind}~0?context=pre&cycle=c1`,
      route: '/exercises/do/:exerciseId',
    });
    expect(screen.get('exercise-panel').getAttribute('data-exercise-id')).toBe(`${kind}~0`);
  });

  // TC-510
  it('says so, with a way out, when there is no such exercise', () => {
    screen = render(<ExercisePageBody store={testStore()} />, {
      path: '/exercises/do/nothing~0',
      route: '/exercises/do/:exerciseId',
    });
    expect(screen.get('exercise-missing').querySelector('a')?.getAttribute('href')).toBe(
      '/exercises',
    );
  });
});

// TC-511
describe('placement', () => {
  it('asks one question, runs exercises through the exercise component, and ends with where to start', async () => {
    const store = testStore();
    screen = render(<PlacementPageBody store={store} now={() => 9000} />);
    expect(screen.find('exercise-panel')).toBeNull();
    await screen.click('placement-answer-no');
    const seen: string[] = [];
    for (let turn = 0; turn < 8 && !screen.find('placement-result'); turn += 1) {
      seen.push(screen.get('exercise-panel').getAttribute('data-exercise-id') ?? '');
      await screen.click('exercise-skip');
    }
    // Two unsolved at level 1 and there is nowhere lower to go.
    expect(seen).toHaveLength(2);
    expect(seen.every((id) => exerciseById(id, 'ja')?.level === 1)).toBe(true);
    if (level1.length > 1) expect(templateIdOf(seen[0]!)).not.toBe(templateIdOf(seen[1]!));
    expect(screen.get('placement-result').getAttribute('data-level')).toBe('0');
    expect(screen.get('placement-start').getAttribute('href')).toBe('/exercises/level/1');
    // TC-554: the result is where to start, not a claim about what the learner can do.
    expect(screen.get('placement-result').querySelector('h2')?.textContent).toBe(
      'レベル 1 の問題から始めましょう',
    );
    expect(store.getState().placement).toEqual({ level: 0, exercises: 2, completedAt: 9000 });
    expect(store.getState().attempts.map((entry) => entry.context)).toEqual([
      'placement',
      'placement',
    ]);
  });
});

// TC-3784
describe('placement across a reload', () => {
  it('opens where the learner was: the same exercise, the same count, and the answers so far', async () => {
    const storage = createMemoryProgressStorage();
    const open = () => createAttemptStore({ learnerId: 'local-test', storage, now: () => 9000 });
    const first = open();
    screen = render(<PlacementPageBody store={first} now={() => 9000} />);
    await screen.click('placement-answer-no');
    await screen.click('exercise-skip');
    const onScreen = screen.get('exercise-panel').getAttribute('data-exercise-id');
    expect(screen.get('placement-progress').textContent).toContain('2 問目');
    screen.unmount();

    // A reload: a new store over the same storage, a new page.
    const second = open();
    screen = render(<PlacementPageBody store={second} now={() => 9000} />);
    expect(screen.find('placement-question')).toBeNull();
    expect(screen.get('exercise-panel').getAttribute('data-exercise-id')).toBe(onScreen);
    expect(screen.get('placement-progress').textContent).toContain('2 問目');

    // The diagnostic goes on from there and ends as it would have.
    await screen.click('exercise-skip');
    expect(screen.get('placement-result').getAttribute('data-level')).toBe('0');
    expect(second.getState().placement).toEqual({ level: 0, exercises: 2, completedAt: 9000 });
    // Once over, the next visit asks the opening question again.
    screen.unmount();
    screen = render(<PlacementPageBody store={open()} now={() => 9000} />);
    expect(screen.find('placement-question')).not.toBeNull();
  });
});

// TC-512
describe('the report', () => {
  it('shows each level, a cycle as before → after per kind of task, and clears only after a yes', async () => {
    const store = testStore();
    const cycle = {
      id: 'c1',
      level: 2 as const,
      templateIds: [VLAN_ID],
      startedAt: 1,
      preExerciseIds: [`${VLAN_ID}~0`],
      lessonsOpened: ['/networking/vlan'],
    };
    store.importJson(
      JSON.stringify({
        version: 1,
        cycles: [cycle],
        attempts: [
          attempt(VLAN_ID, 0, 2, {
            context: 'pre',
            cycleId: 'c1',
            outcome: 'abandoned',
            hintsUsed: 2,
          }),
          ...postSet(cycle).map((id) =>
            attempt(VLAN_ID, Number(id.split('~')[1]), 2, { context: 'post', cycleId: 'c1' }),
          ),
        ],
      }),
    );
    screen = render(<ReportPageBody store={store} />);
    expect(screen.get('report-level-2').textContent).toContain(
      explain(levelSummary(store.getState().attempts, 2), 'ja'),
    );
    expect(screen.get('report-cycle-total-c1').textContent).toContain(
      '学ぶ前：1 問中 0 問 → 学んだあと：4 問中 4 問',
    );
    expect(screen.get(`report-cycle-row-${VLAN_ID}`).textContent).toContain(
      '学ぶ前 0/1 → 学んだあと 4/4（開いたヒント：前 2、あと 0）',
    );
    expect(screen.get('report-cycles').textContent).toContain('証明ではなく');

    await screen.click('report-clear');
    expect(store.getState().attempts).toHaveLength(5);
    await screen.click('report-clear-no');
    expect(store.getState().attempts).toHaveLength(5);
    await screen.click('report-clear');
    await screen.click('report-clear-yes');
    expect(store.getState()).toMatchObject({ attempts: [], cycles: [] });
    expect(screen.find('report-cycle-total-c1')).toBeNull();
  });
});

// TC-551
describe('the short line a level leads with', () => {
  it('says in one line what is still needed, before the whole rule', () => {
    const six = solvedRun(1, 6, 3);
    screen = render(<ExerciseHubBody store={storeWith(six)} />);
    const lead = screen.get('exercises-level-headline-1');
    expect(lead.textContent).toBe(
      'あと 1 問 とけたら、レベル 1 達成です（直近 10 問のうち、いま 6 問）',
    );
    expect(lead.textContent).toBe(headline(levelSummary(six, 1), 'ja'));
    // The short line comes first; the rule follows it.
    expect(
      lead.compareDocumentPosition(screen.get('exercises-level-status-1')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.get('exercises-level-headline-2').textContent).toBe(
      'あと 5 問やると、判定できます',
    );
    screen.unmount();

    screen = render(<ExerciseHubBody store={storeWith(clearingRun(1))} />);
    expect(screen.get('exercises-level-headline-1').textContent).toBe('レベル 1 達成です');
    expect(screen.get('exercises-level-headline-1').getAttribute('data-status')).toBe('cleared');
  });

  it('does not count an exercise that was only opened', () => {
    const opened = attempt(level1[0] ?? 't', 90, 1, {
      outcome: 'abandoned',
      checkPresses: 0,
      firstCheckPassed: false,
    });
    screen = render(<ExerciseHubBody store={storeWith([...solvedRun(1, 4, 3), opened])} />);
    expect(screen.get('exercises-level-headline-1').textContent).toBe(
      'あと 1 問やると、判定できます',
    );
  });
});

// TC-550
describe('the words of the before/after comparison', () => {
  const cycle = {
    id: 'c9',
    level: 1 as const,
    templateIds: [level1[0] ?? 't'],
    startedAt: 1,
    preExerciseIds: [0, 1, 2, 3].map((seed) => `${level1[0] ?? 't'}~${seed}`),
    lessonsOpened: [],
  };
  const pre = cycle.preExerciseIds.map((id) =>
    attempt(level1[0] ?? 't', Number(id.split('~')[1]), 1, { context: 'pre', cycleId: 'c9' }),
  );
  const post = postSet(cycle).map((id) =>
    attempt(level1[0] ?? 't', Number(id.split('~')[1]), 1, { context: 'post', cycleId: 'c9' }),
  );
  const stored = (attempts: ReturnType<typeof attempt>[]) => {
    const store = testStore();
    store.importJson(JSON.stringify({ version: 1, cycles: [cycle], attempts }));
    return store;
  };

  it('after a full "before" set: the next step is the "after" set, and it is called that', () => {
    screen = render(<LevelPageBody store={stored(pre)} />, {
      path: '/exercises/level/1',
      route: '/exercises/level/:level',
    });
    expect(screen.get('exercises-cycle-before').textContent).toBe(
      '学ぶ前は 4 問とも解けました。レッスンのあとに、似た 4 問で確かめましょう。',
    );
    // TC-609: beside "all 4 solved" the level does not say "0 so far" without saying why.
    expect(screen.get('exercises-cycle-not-counted').textContent).toBe(
      '学ぶ前の 4 問は、レベルの判定には入れていません。',
    );
    expect(screen.get('exercises-level-headline-1').textContent).toBe(
      'あと 5 問やると、判定できます',
    );
    expect(screen.get('exercises-cycle-again').textContent).toBe('学んだあとに測る');
  });

  it('the report does not show an "after" set that has not begun as 0 of 4', () => {
    screen = render(<ReportPageBody store={stored(pre)} />);
    const total = screen.get('report-cycle-total-c9').textContent ?? '';
    expect(total).toContain('学んだあと：まだ測っていません');
    expect(total).not.toContain('4 問中 0 問');
    expect(total).not.toContain('途中');
  });

  it('both sets solved in full: says the level may be too easy and links to the next', () => {
    screen = render(<ReportPageBody store={stored([...pre, ...post])} />);
    const note = screen.get('exercises-cycle-ceiling-c9');
    expect(note.textContent).toContain('やさしすぎるかもしれません');
    expect(note.querySelector('a')?.getAttribute('href')).toBe('/exercises/level/2');
    screen.unmount();
    screen = render(<LevelPageBody store={stored([...pre, ...post])} />, {
      path: '/exercises/level/1',
      route: '/exercises/level/:level',
    });
    expect(screen.find('exercises-cycle-ceiling-c9')).not.toBeNull();
  });
});

// TC-666 to TC-670
describe('what "next" opens, and what the level page counts', () => {
  const openLevel = (attempts: ReturnType<typeof attempt>[]) => {
    screen = render(<LevelPageBody store={storeWith(attempts)} now={() => 5000} />, {
      path: '/exercises/level/1',
      route: '/exercises/level/:level',
    });
    return screen;
  };
  const hrefId = (view: Screen, testId: string) =>
    decodeURIComponent(view.get(testId).getAttribute('href') ?? '').replace('/exercises/do/', '');
  const PREFIX = 'l1-prefix-fit';

  // TC-666
  it('with one kind left, that kind is named with the way straight to it, and "next" opens it too', () => {
    const attempts = clearingRun(1).filter((entry) => entry.templateId !== PREFIX);
    const view = openLevel(attempts);
    const line = view.get('exercises-level-missing-1').textContent ?? '';
    // TC-667: a title with marks of its own is not wrapped in the same marks again.
    expect(line).toContain('あと 1 種類：「『/数字』を読んでアドレスを決める」');
    expect(line).not.toContain('「「');
    expect(line).toContain('→ この種類をやる');
    const direct = hrefId(view, `exercises-do-kind-${PREFIX}`);
    expect(templateIdOf(direct)).toBe(PREFIX);
    // An instance that can settle the kind: not a /24.
    expect(exerciseById(direct, 'ja')?.practiceOnly).toBeUndefined();
    expect(templateIdOf(hrefId(view, 'exercises-start-1'))).toBe(PREFIX);
  });

  // TC-668
  it('an exercise opened and left without a Check is the one offered again; a skipped one is not', () => {
    const others = solvedRun(1, 2, 2);
    const left = attempt(PREFIX, 0, 1, {
      outcome: 'abandoned',
      checkPresses: 0,
      firstCheckPassed: false,
    });
    const view = openLevel([...others, left]);
    expect(hrefId(view, 'exercises-start-1')).toBe(`${PREFIX}~0`);
    view.unmount();

    const skipped = { ...left, skipped: true as const };
    const after = openLevel([...others, skipped]);
    expect(hrefId(after, 'exercises-start-1')).not.toBe(`${PREFIX}~0`);
    // And the skip counts against its kind.
    expect(levelSummary([...clearingRun(1), skipped], 1).missingKinds).toEqual([PREFIX]);
  });

  // TC-669
  it('the kinds are listed by what the level rule says of them, and the other number is named for what it is', () => {
    const [first = 't', second = first] = level1;
    const view = openLevel([
      solved(first, 0, 1),
      solved(first, 1, 1),
      failed(second, 0, 1),
      solved(first, 2, 1),
      solved(first, 3, 1),
    ]);
    const done = view.get(`exercises-kind-${first}`);
    expect(done.getAttribute('data-settled')).toBe('true');
    expect(done.textContent).toContain('✓ この種類は OK');
    expect(done.textContent).toContain('（これまでに解いた数：4 問）');
    const open = view.get(`exercises-kind-${second}`);
    expect(open.getAttribute('data-settled')).toBe('false');
    expect(open.textContent).toContain('まだ');
    expect(view.get('exercises-level-headline-1').textContent).toContain(
      '直近 10 問のうち、いま 4 問',
    );
  });
});

describe('the record page and levels without exercises', () => {
  const SAVED = () => storeWith(clearingRun(1)).exportJson();
  const loadFile = async (view: Screen, text: string) => {
    const input = view.get('report-load-file') as HTMLInputElement;
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [new File([text], 'record.json', { type: 'application/json' })],
    });
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  };

  it('TC-3608: lists the levels that have exercises, both tracks, each as a link', () => {
    screen = render(<ReportPageBody store={testStore()} />);
    const view = screen;
    for (const level of [1, 2, 3]) {
      expect(view.get(`report-level-link-${level}`).getAttribute('href')).toBe(
        `/exercises/level/${level}`,
      );
    }
    expect(view.find('report-level-4')).toBeNull();
    for (const level of [1, 2, 3, 4, 5]) {
      expect(view.get(`report-packet-link-${level}`).getAttribute('href')).toBe(
        `/exercises/packet/level/${level}`,
      );
    }
    // The button is named by its own words.
    expect(view.get('report-cycles').textContent).toContain('勉強の前にはかる');
  });

  it('TC-3608: level 4 says it has no exercises and where that practice is; level 9 is no level', () => {
    const at = (level: number) =>
      render(<LevelPageBody store={testStore()} />, {
        path: `/exercises/level/${level}`,
        route: '/exercises/level/:level',
      });
    screen = at(4);
    const none = screen.get('exercises-level-none');
    expect(none.textContent).not.toContain('あと 5 問');
    expect([...none.querySelectorAll('a')].map((link) => link.getAttribute('href'))).toEqual([
      '/exercises/packet/level/4',
      '/exercises/level/3',
    ]);
    expect(screen.find('exercises-level-headline-4')).toBeNull();
    screen.unmount();
    screen = at(9);
    expect(screen.get('exercises-level-none').textContent).toContain('そのレベルはありません');
    expect(screen.find('exercises-level-headline-1')).toBeNull();
  });

  it('TC-3610: a saved record can be loaded again in an empty browser', async () => {
    const store = testStore();
    screen = render(<ReportPageBody store={store} />);
    const view = screen;
    await loadFile(view, SAVED());
    await view.until(() => view.get('report-load-status').textContent !== '');
    expect(store.getState().attempts).toHaveLength(clearingRun(1).length);
    expect(view.get('report-load-status').textContent).toContain(`${clearingRun(1).length} 回分`);
    expect(view.get('report-estimate').dataset.level).toBe('1');
  });

  it('TC-3610: it asks before replacing a record, and a wrong file changes nothing', async () => {
    const store = storeWith([attempt(VLAN_ID, 0, 2)]);
    screen = render(<ReportPageBody store={store} />);
    const view = screen;
    await loadFile(view, 'not a record');
    await view.until(() => view.get('report-load-status').textContent !== '');
    expect(view.get('report-load-status').textContent).toContain('記録のファイルではありません');
    expect(store.getState().attempts).toHaveLength(1);

    await loadFile(view, SAVED());
    await view.until(() => view.find('report-load-confirm') !== null);
    expect(store.getState().attempts).toHaveLength(1);
    await view.click('report-load-no');
    expect(store.getState().attempts).toHaveLength(1);
    await loadFile(view, SAVED());
    await view.until(() => view.find('report-load-confirm') !== null);
    await view.click('report-load-yes');
    expect(store.getState().attempts).toHaveLength(clearingRun(1).length);
  });

  /** The record page in a browser whose course, tests and concept checks live in `storage`. */
  const recordPage = (store: AttemptStore, storage: SafeProgressStorage) =>
    render(
      <ProgressProvider learnerId="local-test" storage={storage}>
        <ReportPageBody store={store} reviewStore={createReviewStore(storage)} storage={storage} />
      </ProgressProvider>,
    );
  const courseRecord = (storage: SafeProgressStorage) => {
    const raw = storage.get(progressStorageKey('local-test'));
    return raw.ok && raw.value ? (JSON.parse(raw.value) as LearnerProgress) : null;
  };

  it('TC-3786: one file carries the exercises, the course and tests, and the concept-check reviews', async () => {
    const here = createMemoryProgressStorage();
    createReviewStore(here).save({ 'arp:q1': { box: 3, dueAt: 5000 } });
    const completion = {
      kind: 'tutorial' as const,
      id: 'course:step-1',
      completedAt: '2026-01-01T00:00:00.000Z',
    };
    here.set(
      progressStorageKey('local-test'),
      JSON.stringify({ ...createEmptyProgress('local-test'), completions: [completion] }),
    );
    let copied = '';
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: (text: string) => ((copied = text), Promise.resolve()) },
    });
    screen = recordPage(storeWith(clearingRun(1)), here);
    expect(screen.get('report-export').textContent).toContain('理解度チェック');
    expect(screen.get('report-export').textContent).not.toContain('入りません');
    await screen.click('report-copy');
    await screen.until(() => copied !== '');
    screen.unmount();

    // Another browser: nothing in it yet.
    const there = createMemoryProgressStorage();
    const store = testStore();
    screen = recordPage(store, there);
    const view = screen;
    await loadFile(view, copied);
    await view.until(() => view.get('report-load-status').textContent !== '');
    expect(store.getState().attempts).toHaveLength(clearingRun(1).length);
    expect(createReviewStore(there).load()).toEqual({ 'arp:q1': { box: 3, dueAt: 5000 } });
    expect(courseRecord(there)?.completions.map((entry) => entry.id)).toEqual(['course:step-1']);
    expect(view.get('report-load-status').textContent).toContain('理解度チェック');
  });

  it('TC-3787: a file saved by an older version still loads, and leaves the rest as it was', async () => {
    const here = createMemoryProgressStorage();
    createReviewStore(here).save({ 'dns:q2': { box: 2, dueAt: 7000 } });
    const store = testStore();
    screen = recordPage(store, here);
    const view = screen;
    // Version 1 files hold the exercises only.
    await loadFile(view, SAVED());
    await view.until(() => view.get('report-load-status').textContent !== '');
    expect(store.getState().attempts).toHaveLength(clearingRun(1).length);
    expect(createReviewStore(here).load()).toEqual({ 'dns:q2': { box: 2, dueAt: 7000 } });
    expect(view.get('report-load-status').textContent).not.toContain('理解度チェック');
    // A file from a version after this one changes nothing.
    await loadFile(view, JSON.stringify({ version: 3, attempts: [], cycles: [] }));
    await view.until(() => view.get('report-load-status').textContent!.includes('新しい版'));
    expect(store.getState().attempts).toHaveLength(clearingRun(1).length);
  });

  it('TC-3864: the file carries the course step to resume at, and loading it puts the learner back there', async () => {
    const here = createMemoryProgressStorage();
    here.set('netlab-course-step', '4');
    let copied = '';
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: (text: string) => ((copied = text), Promise.resolve()) },
    });
    screen = recordPage(storeWith(clearingRun(1)), here);
    await screen.click('report-copy');
    await screen.until(() => copied !== '');
    screen.unmount();

    const there = createMemoryProgressStorage();
    screen = recordPage(testStore(), there);
    const view = screen;
    await loadFile(view, copied);
    await view.until(() => view.get('report-load-status').textContent !== '');
    const step = there.get('netlab-course-step');
    expect(step.ok && step.value).toBe('4');
  });

  it('TC-3865: a version 2 file saved without a course step still loads and leaves the step as it was', async () => {
    const here = createMemoryProgressStorage();
    here.set('netlab-course-step', '2');
    const store = testStore();
    screen = recordPage(store, here);
    const view = screen;
    const older = {
      ...JSON.parse(SAVED()),
      version: 2,
      review: { 'arp:q1': { box: 1, dueAt: 10 } },
    };
    await loadFile(view, JSON.stringify(older));
    await view.until(() => view.get('report-load-status').textContent !== '');
    expect(store.getState().attempts).toHaveLength(clearingRun(1).length);
    expect(createReviewStore(here).load()).toEqual({ 'arp:q1': { box: 1, dueAt: 10 } });
    const step = here.get('netlab-course-step');
    expect(step.ok && step.value).toBe('2');
  });

  it('TC-3602: every lesson an exercise links to has a title in both languages', () => {
    const paths = [
      ...([1, 2, 3] as const).flatMap((level) => levelTemplates(level).flatMap((t) => t.lessons)),
      ...PACKET_TEMPLATES.flatMap((template) => template.generate(0).lessons),
    ];
    for (const path of new Set(paths)) {
      const title = lessonTitle(path);
      expect(title.en, path).not.toContain(path);
      expect(title.en, path).not.toMatch(/^Lesson$/);
      expect(title.ja, path).not.toBe('レッスン');
    }
  });
});
