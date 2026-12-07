import Dexie from 'dexie'
import { db, type SetLog, type Workout } from './db'

export function workoutTitle(w: Pick<Workout, 'name' | 'focus'>): string {
  return w.focus ? `${w.name} · ${w.focus}` : w.name
}

/** Starting a workout is what marks the day as trained. */
export async function startSession(workout: Workout): Promise<number> {
  const program = workout.programId != null ? await db.programs.get(workout.programId) : undefined
  const id = await db.sessions.add({
    workoutId: workout.id,
    programId: workout.programId,
    workoutName: workoutTitle(workout),
    label: program?.label,
    notes: workout.notes,
    guidance: workout.guidance,
    cardio: workout.cardio,
    items: workout.items,
    startedAt: Date.now(),
  })
  return id as number
}

/** Latest completed set per exercise (for "último: 40 kg" hints). */
export async function lastSets(exerciseIds: string[]): Promise<Map<string, SetLog>> {
  const map = new Map<string, SetLog>()
  for (const id of new Set(exerciseIds)) {
    const s = await db.sets
      .where('[exerciseId+at]')
      .between([id, Dexie.minKey], [id, Dexie.maxKey])
      .reverse()
      .filter((x) => x.done)
      .first()
    if (s) map.set(id, s)
  }
  return map
}

export function dayKey(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

/** Monday 00:00 of the week containing ts. */
export function startOfWeek(ts: number): Date {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d
}
