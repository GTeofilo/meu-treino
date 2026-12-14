/** What the lock screen notification shows during a workout (pure, no database access). */
import type { Session, SetLog } from './db'
import { cardioMinutes } from './programs'
import { setDefaults } from './sets'

export interface LiveState {
  exercise: string
  detail: string
  /** Workout item shown; empty when there is none. */
  uid: string
  /** Set to register, -1 when there is none (exercise or workout complete). */
  setIndex: number
  weight?: number
  reps?: number
  restSec: number
  /** Rest end (epoch ms), 0 when not resting. */
  restEnd: number
  sessionStart: number
  /** Name of the next exercise; absent on the last one. */
  nextLabel?: string
  /**
   * What the card shows after "Próximo", so it switches at once even while the app is asleep in
   * the background (the app catches up when it runs again).
   */
  nextState?: Omit<LiveState, 'nextState'>
}

/** Tap on a notification button, sent back by the native side. */
export interface LiveAction {
  type: 'values' | 'done' | 'next' | 'rest'
  uid: string
  setIndex: number
  weight?: number
  reps?: number
  /** For 'rest': seconds added (+15/−15), or 0 to skip the rest. */
  seconds?: number
}

type RestTimer = NonNullable<Session['restTimer']>

/** Rest timer after a rest button on the card; null when the rest is over (skipped). */
export function applyRestAction(rest: RestTimer | undefined, seconds: number, now: number): RestTimer | null {
  if (!rest || rest.end <= now || seconds === 0) return null
  const end = rest.end + seconds * 1000
  if (end <= now) return null
  return { end, total: seconds > 0 ? rest.total + seconds : rest.total }
}

type LiveSession = Pick<Session, 'items' | 'startedAt' | 'restTimer' | 'cardio' | 'cardioDone'>

export function buildLiveState(
  session: LiveSession,
  logs: SetLog[],
  previous: Map<string, SetLog[]> | undefined,
  nameOf: (exerciseId: string) => string,
  openUid: string | null,
): LiveState {
  const state: LiveState = stateFor(session, logs, previous, nameOf, openUid)
  const idx = session.items.findIndex((it) => it.uid === state.uid)
  const next = idx >= 0 ? session.items[idx + 1] : undefined
  if (next) state.nextState = stateFor(session, logs, previous, nameOf, next.uid)
  return state
}

function stateFor(
  session: LiveSession,
  logs: SetLog[],
  previous: Map<string, SetLog[]> | undefined,
  nameOf: (exerciseId: string) => string,
  openUid: string | null,
): Omit<LiveState, 'nextState'> {
  const items = session.items
  const done = (uid: string) => logs.filter((l) => l.itemUid === uid && l.done).length
  const base = { restSec: 0, restEnd: session.restTimer?.end ?? 0, sessionStart: session.startedAt, uid: '', setIndex: -1 }

  if (openUid === 'cardio' && session.cardio) {
    return { ...base, exercise: 'Aeróbico', detail: session.cardioDone ? `${session.cardioDone.minutes} min registrados` : `Meta: ${cardioMinutes(session.cardio)}` }
  }

  const idx = Math.max(
    items.findIndex((it) => it.uid === openUid),
    openUid ? -1 : items.findIndex((it) => done(it.uid) < it.sets),
  )
  const item = items[idx]
  if (!item) {
    return {
      ...base,
      exercise: 'Todas as séries feitas',
      detail: session.cardio && !session.cardioDone ? `Falta o aeróbico (${cardioMinutes(session.cardio)})` : 'Abra o app para finalizar o treino',
    }
  }

  const next = items[idx + 1]
  const logAt = (i: number) => logs.find((l) => l.itemUid === item.uid && l.setIndex === i)
  const rows = Math.max(item.sets, ...logs.filter((l) => l.itemUid === item.uid).map((l) => l.setIndex + 1))
  let setIndex = -1
  for (let i = 0; i < rows; i++) {
    if (!logAt(i)?.done) {
      setIndex = i
      break
    }
  }

  const common = {
    ...base,
    exercise: nameOf(item.exerciseId),
    uid: item.uid,
    restSec: item.restSec,
    nextLabel: next ? nameOf(next.exerciseId) : undefined,
  }
  if (setIndex < 0) return { ...common, detail: `Exercício concluído · ${done(item.uid)} séries` }

  const log = logAt(setIndex)
  const def = setDefaults(item, setIndex, previous?.get(item.exerciseId), logAt)
  const label = setIndex < item.sets ? `Série ${setIndex + 1} de ${item.sets}` : `Série extra ${setIndex + 1}`
  return {
    ...common,
    setIndex,
    detail: `${label} · meta ${item.reps}`,
    weight: log?.weight ?? def.weight ?? undefined,
    reps: log?.reps ?? def.reps ?? undefined,
  }
}
