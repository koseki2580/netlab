/**
 * TC-3605 — what follows a test or a level on the learning path (REQ-673): the
 * stage's own exercises, and the checkpoint after the one just done.
 */
import { describe, expect, it } from 'vitest';
import { exercisePool } from '../exercises/exerciseSource';
import { packetTemplates } from '../exercises/packet/packetSource';
import { checkpointAfter, checkpointWords, stageExercises } from './nextOnPath';
import { STAGES, checkpointPath } from './stages';

describe('what follows on the learning path', () => {
  it('TC-3605: a test names the exercises of its own stage, none where it has none', () => {
    const paths = (level: number) => stageExercises(level).map(checkpointPath);
    expect(paths(5)).toEqual([]); // stage 1
    expect(paths(6)).toEqual(['/exercises/level/1', '/exercises/packet/level/1']); // stage 2
    expect(paths(1)).toEqual([]); // stage 4
    expect(paths(2)).toEqual(['/exercises/level/3', '/exercises/packet/level/4']); // stage 5
    expect(paths(4)).toEqual(['/exercises/packet/level/5']); // stage 6, second test
    expect(paths(8)).toEqual([]); // stage 7
  });

  it('TC-3605: a level leads to the next checkpoint of its stage', () => {
    const after = (kind: 'config' | 'packet', level: 1 | 2 | 3 | 4) => {
      const next = checkpointAfter({ kind, level });
      return next ? `${next.stage} ${checkpointPath(next.checkpoint)}` : null;
    };
    expect(after('config', 1)).toBe('2 /exercises/packet/level/1');
    expect(after('packet', 1)).toBe('2 /course/exam/2');
    expect(after('config', 2)).toBe('3 /exercises/packet/level/2');
    expect(after('packet', 3)).toBe('3 /course/exam/3');
    expect(after('config', 3)).toBe('5 /exercises/packet/level/4');
  });

  it('TC-3605: no checkpoint on the path is a level without exercises, and each has a name', () => {
    for (const checkpoint of STAGES.flatMap((stage) => stage.checkpoints)) {
      if (checkpoint.kind === 'config') expect(exercisePool(checkpoint.level)).not.toEqual([]);
      if (checkpoint.kind === 'packet') expect(packetTemplates(checkpoint.level)).not.toEqual([]);
      expect(checkpointWords(checkpoint).ja).not.toBe('');
    }
  });
});
