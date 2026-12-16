import { PACKET_LEVEL_NAMES } from '../exercises/packet/packetSource';
import { LEVEL_NAMES } from '../exercises/ui/pageParts';
import { COURSE_STEPS } from './courseSteps';
import { STAGES, examStageName, type Checkpoint, type Localised, type StageNumber } from './stages';

/**
 * What to do next, by the learning path (REQ-673): the same names and the same
 * order on the path page, a test's score card and a cleared level.
 */

/** What a checkpoint is called, wherever it is linked. */
export function checkpointWords(checkpoint: Checkpoint): Localised {
  switch (checkpoint.kind) {
    case 'course':
      return {
        en: `The getting-started course (${COURSE_STEPS.length} steps)`,
        ja: `入門コース（${COURSE_STEPS.length} ステップ）`,
      };
    case 'config':
      return {
        en: `Exercises, level ${checkpoint.level}: ${LEVEL_NAMES[checkpoint.level].en}`,
        ja: `実習問題 レベル ${checkpoint.level}：${LEVEL_NAMES[checkpoint.level].ja}`,
      };
    case 'packet':
      return {
        en: `Packet exercises, level ${checkpoint.level}: ${PACKET_LEVEL_NAMES[checkpoint.level].en}`,
        ja: `パケットの問題 レベル ${checkpoint.level}：${PACKET_LEVEL_NAMES[checkpoint.level].ja}`,
      };
    case 'exam':
      // Named by its stage, never by the old level names (REQ-198).
      return examStageName(checkpoint.level);
  }
}

const same = (a: Checkpoint, b: Checkpoint): boolean =>
  a.kind === b.kind && ('level' in a ? a.level : 0) === ('level' in b ? b.level : 0);

/** The exercise levels of the stage a test closes; none where the stage has none. */
export function stageExercises(examLevel: number): readonly Checkpoint[] {
  const stage = STAGES.find(({ checkpoints }) =>
    checkpoints.some((entry) => same(entry, { kind: 'exam', level: examLevel })),
  );
  return (stage?.checkpoints ?? []).filter(({ kind }) => kind === 'config' || kind === 'packet');
}

/** What its stage asks for after this checkpoint; null for the last one, or one no stage has. */
export function checkpointAfter(
  checkpoint: Checkpoint,
): { readonly stage: StageNumber; readonly checkpoint: Checkpoint } | null {
  for (const stage of STAGES) {
    const index = stage.checkpoints.findIndex((entry) => same(entry, checkpoint));
    const next = index === -1 ? undefined : stage.checkpoints[index + 1];
    if (next) return { stage: stage.number, checkpoint: next };
  }
  return null;
}
