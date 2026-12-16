import { useOptionalProgress } from '../../src/progress';
import type { AttemptStore } from '../exercises/store/attemptStore';
import { useExerciseStore } from '../exercises/ui/useExerciseStore';
import { COURSE_STEPS, courseProgressId } from './courseSteps';
import { EXAM_LEVELS } from './examLevels';
import { stageFacts, type StageFacts } from './stages';

/** What this learner has passed, from the progress record and the exercise record. */
export function useStageFacts(store?: AttemptStore): StageFacts {
  const { isCompleted } = useOptionalProgress();
  const device = useExerciseStore(store, 'device');
  const packet = useExerciseStore(store, 'packet');
  return stageFacts({
    isCompleted: (id) => isCompleted(id),
    courseStepIds: COURSE_STEPS.map((step) => courseProgressId(step.id)),
    deviceAttempts: device.state.attempts,
    packetAttempts: packet.state.attempts,
    examLevels: EXAM_LEVELS.map((level) => level.level),
  });
}
