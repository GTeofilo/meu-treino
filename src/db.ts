import Dexie, { type EntityTable, type Table } from 'dexie'
import type { CardioPlan, GoalId, Level, SplitId } from './programs'
import { SEED_EXERCISES } from './seed'

export interface Exercise {
  /** free-exercise-db id for catalogue exercises, `custom-…` for user-created ones. */
  id: string
  name: string
  group: string
  equipment?: string
  /** Relative free-exercise-db paths ("Leg_Press/0.jpg") or absolute URLs. */
  images: string[]
  instructions?: string
  /** YouTube or direct video link. */
  videoUrl?: string
  /** Photo or video uploaded by the user, stored on the device. */
  media?: Blob
  mediaType?: 'image' | 'video'
  source: 'seed' | 'library' | 'custom'
  createdAt: number
}

export interface WorkoutItem {
  uid: string
  exerciseId: string
  sets: number
  /** Free text so ranges work: "10", "8-12", "30s". */
  reps: string
  restSec: number
  notes?: string
}

/** A ready-made program the user picked (goal + split + level). */
export interface Program {
  id?: number
  goal: GoalId
  split: SplitId
  level: Level
  label: string
  /** 1 = shown on the home page. Only one program is active at a time. */
  active: 0 | 1
  createdAt: number
  /** Start of the current phase (kept when only the split changes). Defaults to createdAt. */
  phaseStart?: number
}

export interface Workout {
  id?: number
  name: string
  items: WorkoutItem[]
  order: number
  createdAt: number
  /** Set for workouts generated from a program. */
  programId?: number
  letter?: string
  focus?: string
  /** Workout-level note, e.g. cardio after the session. */
  notes?: string
  /** Effort and progression guidance for the level. */
  guidance?: string
  /** Aerobic block done after the weights. */
  cardio?: CardioPlan
}

export interface Session {
  id?: number
  workoutId?: number
  programId?: number
  workoutName: string
  /** Program/level label at the time, e.g. "ABC · Hipertrofia · Médio". */
  label?: string
  notes?: string
  guidance?: string
  cardio?: CardioPlan
  /** Aerobic work actually done. */
  cardioDone?: { minutes: number; modality?: string }
  /** Running rest timer, kept here so it survives the app being closed by Android. */
  restTimer?: { end: number; total: number }
  /** Aerobic stopwatch state (same reason). */
  cardioClock?: { startedAt: number | null; accumulated: number }
  /** Snapshot of the workout when the session started, so later edits don't rewrite history. */
  items: WorkoutItem[]
  startedAt: number
  /** Undefined while the workout is in progress. */
  finishedAt?: number
}

export interface SetLog {
  id?: number
  sessionId: number
  exerciseId: string
  /** Position of the exercise inside the session (same exercise may repeat). */
  itemUid: string
  setIndex: number
  weight: number | null
  reps: number | null
  done: boolean
  at: number
}

// 'relaxed' commits sooner on Chrome: less time spent mid-transaction if the app is killed.
export const db = new Dexie('meu-treino', { chromeTransactionDurability: 'relaxed' }) as Dexie & {
  exercises: EntityTable<Exercise, 'id'>
  programs: EntityTable<Program, 'id'>
  workouts: EntityTable<Workout, 'id'>
  sessions: EntityTable<Session, 'id'>
  sets: EntityTable<SetLog, 'id'>
}

db.version(1).stores({
  exercises: 'id, name, group, source',
  workouts: '++id, order',
  sessions: '++id, workoutId, startedAt, finishedAt',
  sets: '++id, sessionId, exerciseId, [sessionId+itemUid+setIndex], [exerciseId+at]',
})

db.version(2)
  .stores({
    programs: '++id, active',
    workouts: '++id, order, programId',
    sessions: '++id, workoutId, programId, startedAt, finishedAt',
  })
  .upgrade((tx) => addMissingSeed(tx.table('exercises')))

function seedRows(): Exercise[] {
  const now = Date.now()
  return SEED_EXERCISES.map(([id, name, group, instructions]) => ({
    id,
    name,
    group,
    instructions,
    images: [`${id}/0.jpg`, `${id}/1.jpg`],
    source: 'seed',
    createdAt: now,
  }))
}

async function addMissingSeed(table: Table<Exercise, string>) {
  const existing = new Set(await table.toCollection().primaryKeys())
  await table.bulkAdd(seedRows().filter((e) => !existing.has(e.id)))
}

db.on('populate', (tx) => {
  tx.table('exercises').bulkAdd(seedRows())
})

/** Asks the browser not to evict our data under storage pressure. */
export async function requestPersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) return false
  if (await navigator.storage.persisted()) return true
  return navigator.storage.persist()
}

/**
 * Surface database problems instead of failing silently (e.g. the app hanging
 * because another open copy of the app is blocking an upgrade).
 */
db.on('blocked', () => {
  alert('O banco de dados do app está bloqueado por outra aba ou janela do Meu Treino aberta. Feche as outras e abra o app de novo.')
})
db.on('versionchange', () => {
  db.close()
  location.reload()
  return false
})
db.open().catch((e: { name?: string; message?: string }) => {
  console.error(e)
  alert(`Não foi possível abrir os dados do app.\n\nDetalhe: ${e?.name ?? ''} ${e?.message ?? String(e)}`)
})

/*
 * Android Chrome can keep a frozen/killed page's database connection alive and
 * leave every later open hanging until Chrome is force-stopped. Close the
 * connection whenever the page is hidden, frozen or unloaded (pending writes
 * still finish), and reopen it when the page comes back.
 */
function pauseDb() {
  if (db.isOpen()) db.close({ disableAutoOpen: false })
}
function resumeDb() {
  if (!db.isOpen()) db.open().catch(() => {})
}
document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? pauseDb() : resumeDb()))
window.addEventListener('pagehide', pauseDb)
document.addEventListener('freeze', pauseDb)
window.addEventListener('pageshow', resumeDb)
document.addEventListener('resume', resumeDb)

/** true when a tiny read finishes within `ms`. */
async function respondsWithin(ms: number) {
  return Promise.race([
    db.exercises.limit(1).count().then(
      () => true,
      () => false,
    ),
    new Promise<boolean>((r) => setTimeout(() => r(false), ms)),
  ])
}

/**
 * Checks the database still answers; if not, drops the connection and opens a
 * new one. Returns false when it stays stuck (only a Chrome restart helps then).
 */
export async function ensureDbResponsive(): Promise<boolean> {
  if (await respondsWithin(4000)) return true
  db.close({ disableAutoOpen: false })
  await Promise.race([db.open().catch(() => {}), new Promise((r) => setTimeout(r, 4000))])
  return respondsWithin(4000)
}
