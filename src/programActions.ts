import { db } from './db'
import { buildProgram, phaseEnd, programLabel, type GoalId, type Level, type SplitId } from './programs'

/** Makes the picked ready-made program the active one, replacing the previous program's workouts. */
export async function adoptProgram(goal: GoalId, split: SplitId, level: Level) {
  const built = buildProgram(goal, split, level)
  const now = Date.now()
  await db.transaction('rw', db.programs, db.workouts, async () => {
    // Plain scans instead of index lookups: tolerant of an older/partial schema on the device.
    const old = await db.programs.filter((p) => !!p.active).toArray()
    // Same goal and level, only another split: the phase keeps counting from where it was.
    // (Only while that phase is still running; after it ends, a new pick starts a new phase.)
    const same = old.find((p) => p.goal === goal && p.level === level && now < phaseEnd(p.goal, p.level, p.phaseStart ?? p.createdAt))
    const phaseStart = same ? (same.phaseStart ?? same.createdAt) : now
    for (const p of old) {
      await db.programs.update(p.id!, { active: 0 })
      // Workouts of the old program go away; sessions keep their own snapshot, so history stays intact.
      await db.workouts.filter((w) => w.programId === p.id).delete()
    }
    const programId = (await db.programs.add({
      goal,
      split,
      level,
      label: programLabel(goal, split, level),
      active: 1,
      createdAt: now,
      phaseStart,
    })) as number
    await db.workouts.bulkAdd(
      built.map((w, order) => ({
        name: w.name,
        letter: w.letter,
        focus: w.focus,
        items: w.items,
        cardio: w.cardio,
        guidance: w.guidance,
        programId,
        order,
        createdAt: now,
      })),
    )
  })
}
