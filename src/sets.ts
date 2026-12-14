import type { SetLog, WorkoutItem } from './db'
import { parseNumber } from './utils'

export interface SetValues {
  weight: number | null
  reps: number | null
}

/**
 * Default weight/reps for a set: last workout's same set when there is one;
 * otherwise carry down whatever was filled (or suggested) in the set above.
 *
 * @param previous sets of this exercise from the last session it was done, by set index
 * @param logAt    this session's log for a set index of the same item, if any
 */
export function setDefaults(
  item: Pick<WorkoutItem, 'reps'>,
  setIndex: number,
  previous: SetLog[] | undefined,
  logAt: (setIndex: number) => Pick<SetLog, 'weight' | 'reps'> | undefined,
): SetValues {
  const prevSet = previous?.[setIndex]
  const above = setIndex > 0 ? logAt(setIndex - 1) : undefined
  if (setIndex > 0 && (above?.weight != null || !prevSet)) {
    const up = setDefaults(item, setIndex - 1, previous, logAt)
    return { weight: above?.weight ?? up.weight, reps: above?.reps ?? up.reps }
  }
  const targetReps = parseNumber(item.reps.match(/\d+/)?.[0] ?? '')
  return { weight: prevSet?.weight ?? null, reps: prevSet?.reps ?? targetReps }
}
