import Dexie from 'dexie'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { CardioCard } from '../components/CardioCard'
import { ExerciseMedia, ExerciseThumb } from '../components/ExerciseMedia'
import { SwapPicker } from '../components/SwapPicker'
import { db, type Session, type SetLog, type WorkoutItem } from '../db'
import { useNow } from '../hooks'
import { prefetchWorkoutPhotos } from '../imageCache'
import { loadPlaylist } from '../music'
import { applyRestAction, buildLiveState, type LiveAction } from '../live'
import { isNative, liveStop, liveUpdate, onLiveAction } from '../native'
import { cardioMinutes } from '../programs'
import { setDefaults } from '../sets'
import { formatClock, formatNumber, parseNumber } from '../utils'

type Draft = { weight?: string; reps?: string }

/** Keeps the screen on during the workout (Android Chrome supports this). */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    const request = async () => {
      try {
        if (document.visibilityState === 'visible') lock = await navigator.wakeLock?.request('screen')
      } catch {
        /* not supported or denied: fine */
      }
    }
    request()
    document.addEventListener('visibilitychange', request)
    return () => {
      document.removeEventListener('visibilitychange', request)
      lock?.release().catch(() => {})
    }
  }, [])
}

let audioCtx: AudioContext | null = null
function unlockAudio() {
  try {
    audioCtx ??= new AudioContext()
    if (audioCtx.state === 'suspended') audioCtx.resume()
  } catch {
    /* ignore */
  }
}
function beep() {
  if (!audioCtx) return
  const t = audioCtx.currentTime
  for (const offset of [0, 0.25]) {
    const osc = audioCtx.createOscillator()
    const gain = audioCtx.createGain()
    osc.frequency.value = 880
    gain.gain.setValueAtTime(0.25, t + offset)
    gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.18)
    osc.connect(gain).connect(audioCtx.destination)
    osc.start(t + offset)
    osc.stop(t + offset + 0.2)
  }
}

const key = (itemUid: string, setIndex: number) => `${itemUid}:${setIndex}`

export function SessionRun() {
  const sessionId = Number(useParams().id)
  const navigate = useNavigate()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const openUid = params.get('ex')
  useWakeLock()
  useEffect(() => {
    prefetchWorkoutPhotos().catch(() => {})
  }, [])

  const session = useLiveQuery(() => db.sessions.get(sessionId), [sessionId])
  const logs = useLiveQuery(() => db.sets.where('sessionId').equals(sessionId).toArray(), [sessionId])
  const exercises = useLiveQuery(() => db.exercises.toArray(), [])
  const byId = useMemo(() => new Map(exercises?.map((e) => [e.id, e])), [exercises])

  /** Sets from the last time each exercise was done: reference and default values. */
  const previous = useLiveQuery(async () => {
    const map = new Map<string, SetLog[]>()
    if (!session) return map
    for (const exId of new Set(session.items.map((i) => i.exerciseId))) {
      const recent = await db.sets
        .where('[exerciseId+at]')
        .between([exId, Dexie.minKey], [exId, Dexie.maxKey])
        .reverse()
        .filter((s) => s.done && s.sessionId !== sessionId)
        .limit(40)
        .toArray()
      if (recent.length === 0) continue
      const { sessionId: sid, itemUid } = recent[0]
      map.set(
        exId,
        recent.filter((s) => s.sessionId === sid && s.itemUid === itemUid).sort((a, b) => a.setIndex - b.setIndex),
      )
    }
    return map
  }, [session?.id])

  const logMap = useMemo(() => new Map(logs?.map((l) => [key(l.itemUid, l.setIndex), l])), [logs])
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})

  // Rest timer and aerobic stopwatch are stored in the session, so they keep running while moving
  // between screens and survive Android closing the app in the background.
  const rest = session?.restTimer ?? null
  // In the Android app the workout card alerts when the app is not on screen (see WorkoutService).
  const setRest = (next: Session['restTimer'] | null) => db.sessions.update(sessionId, { restTimer: next ?? undefined })
  const now = useNow(250, rest != null)
  const clock = useNow(1000)
  const restLeft = rest ? (rest.end - now) / 1000 : 0
  const beeped = useRef(false)
  const [swapOpen, setSwapOpen] = useState(false)
  const [playlist] = useState(loadPlaylist)

  const cardioClock = session?.cardioClock ?? { startedAt: null, accumulated: 0 }
  const setCardioClock = (next: NonNullable<Session['cardioClock']>) => db.sessions.update(sessionId, { cardioClock: next })
  const [cardioMin, setCardioMin] = useState('')
  const [cardioModality, setCardioModality] = useState('Bike')
  const cardioRunning = cardioClock.startedAt != null
  /** Exact elapsed time at the moment of a tap (the displayed value updates once per second). */
  const cardioElapsedNow = () => cardioClock.accumulated + (cardioClock.startedAt != null ? Date.now() - cardioClock.startedAt : 0)
  const cardioNow = useNow(1000, cardioRunning)
  const cardioElapsed = cardioClock.accumulated + (cardioClock.startedAt != null ? cardioNow - cardioClock.startedAt : 0)
  const cardioTargetHit = useRef(false)

  useEffect(() => {
    const target = session?.cardio?.min
    if (!target || !cardioRunning || cardioTargetHit.current || cardioElapsed < target * 60000) return
    cardioTargetHit.current = true
    navigator.vibrate?.([250, 120, 250])
    beep()
  }, [cardioElapsed, cardioRunning, session?.cardio?.min])

  useEffect(() => {
    if (!rest || restLeft > 0 || beeped.current) return
    beeped.current = true
    // App in the background or phone locked: the workout card does the alert (one alert, not two).
    if (isNative() && document.visibilityState !== 'visible') return
    navigator.vibrate?.([250, 120, 250])
    beep()
  }, [rest, restLeft])

  const restEnd = rest?.end
  useEffect(() => {
    if (restEnd == null) return
    beeped.current = restEnd <= Date.now()
    const t = setTimeout(() => {
      db.sessions.update(sessionId, { restTimer: undefined })
    }, Math.max(0, restEnd + 2000 - Date.now()))
    return () => clearTimeout(t)
  }, [restEnd, sessionId])

  // Lock screen notification (APK): current exercise and set, weight/reps controls and rest.
  const live = useMemo(
    () =>
      session && logs && !session.finishedAt
        ? buildLiveState(session, logs, previous, (id) => byId.get(id)?.name ?? 'Exercício', openUid)
        : null,
    [session, logs, previous, byId, openUid],
  )
  useEffect(() => {
    if (live) liveUpdate(live)
  }, [live])
  // Taps arrive at any time; they wait here until the session data is loaded.
  const liveHandler = useRef<((a: LiveAction) => void) | null>(null)
  const liveQueue = useRef<LiveAction[]>([])
  useEffect(() => onLiveAction((a) => (liveHandler.current ? liveHandler.current(a) : liveQueue.current.push(a))), [])
  useEffect(() => {
    if (liveHandler.current && liveQueue.current.length) liveQueue.current.splice(0).forEach(liveHandler.current)
  })

  if (session === null || (session && session.finishedAt)) {
    return <Navigate to={session ? `/historico/${sessionId}` : '/'} replace />
  }
  if (!session || !logs) return null

  /* ---------------- data helpers ---------------- */

  /**
   * Writes one set. `patch` may be computed from the stored row: writes run in order, so it sees
   * values typed just before (the screen's copy can still be a few ms behind).
   */
  const upsert = (item: WorkoutItem, setIndex: number, patchOrFn: Partial<SetLog> | ((existing?: SetLog) => Partial<SetLog>)) =>
    db.transaction('rw', db.sets, async () => {
      const existing = await db.sets
        .where('[sessionId+itemUid+setIndex]')
        .equals([sessionId, item.uid, setIndex])
        .first()
      const patch = typeof patchOrFn === 'function' ? patchOrFn(existing) : patchOrFn
      if (existing) await db.sets.update(existing.id!, patch)
      else
        await db.sets.add({
          sessionId,
          exerciseId: item.exerciseId,
          itemUid: item.uid,
          setIndex,
          weight: null,
          reps: null,
          done: false,
          at: Date.now(),
          ...patch,
        })
    })

  const rowsFor = (item: WorkoutItem) => {
    let n = item.sets
    for (const l of logs) if (l.itemUid === item.uid) n = Math.max(n, l.setIndex + 1)
    return n
  }
  const doneFor = (item: WorkoutItem) => logs.filter((l) => l.itemUid === item.uid && l.done).length

  const defaultsFor = (item: WorkoutItem, setIndex: number) =>
    setDefaults(item, setIndex, previous?.get(item.exerciseId), (i) => logMap.get(key(item.uid, i)))

  const onInput = (item: WorkoutItem, setIndex: number, field: 'weight' | 'reps', value: string) => {
    const k = key(item.uid, setIndex)
    setDrafts((d) => ({ ...d, [k]: { ...d[k], [field]: value } }))
    upsert(item, setIndex, { [field]: parseNumber(value) })
  }

  const toggleDone = async (item: WorkoutItem, setIndex: number) => {
    unlockAudio()
    const def = defaultsFor(item, setIndex)
    let completed = false
    await upsert(item, setIndex, (existing) => {
      if (existing?.done) return { done: false }
      completed = true
      // Values from the stored row: a weight typed right before tapping ✓ is already saved there.
      return { done: true, weight: existing?.weight ?? def.weight, reps: existing?.reps ?? def.reps, at: Date.now() }
    })
    if (completed && item.restSec > 0) setRest({ end: Date.now() + item.restSec * 1000, total: item.restSec })
  }

  const completeSet = async (item: WorkoutItem, setIndex: number, values: Pick<SetLog, 'weight' | 'reps'>) => {
    await upsert(item, setIndex, { done: true, ...values, at: Date.now() })
    if (item.restSec > 0) setRest({ end: Date.now() + item.restSec * 1000, total: item.restSec })
  }

  /** Rest changes apply to this session's copy of the workout only. */
  const adjustRest = (item: WorkoutItem, delta: number) =>
    db.sessions.update(sessionId, {
      items: session.items.map((it) => (it.uid === item.uid ? { ...it, restSec: Math.max(0, it.restSec + delta) } : it)),
    })

  /** Swap is allowed while no set of the exercise was completed. */
  const swapExercise = async (item: WorkoutItem, exerciseId: string, permanent: boolean) => {
    await db.transaction('rw', db.sets, db.sessions, db.workouts, async () => {
      await db.sets
        .where('sessionId')
        .equals(sessionId)
        .filter((s) => s.itemUid === item.uid && !s.done)
        .delete()
      await db.sessions.update(sessionId, {
        items: session.items.map((it) => (it.uid === item.uid ? { ...it, exerciseId } : it)),
      })
      if (permanent && session.workoutId != null) {
        const w = await db.workouts.get(session.workoutId)
        if (w) await db.workouts.update(w.id!, { items: w.items.map((it) => (it.uid === item.uid ? { ...it, exerciseId } : it)) })
      }
    })
    setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([k]) => !k.startsWith(`${item.uid}:`))))
    setSwapOpen(false)
  }

  const saveCardio = async () => {
    const minutes = parseNumber(cardioMin) ?? Math.round(cardioElapsed / 60000)
    if (!minutes) return
    await db.sessions.update(sessionId, {
      cardioDone: { minutes, modality: cardioModality },
      cardioClock: { startedAt: null, accumulated: cardioElapsedNow() },
    })
    backToList()
  }

  const finish = async () => {
    const done = logs.filter((l) => l.done).length
    if (done === 0 && !confirm('Nenhuma série foi concluída. Finalizar mesmo assim? O dia continua marcado como treinado.')) return
    await db.transaction('rw', db.sets, db.sessions, async () => {
      await db.sets.where('sessionId').equals(sessionId).filter((s) => !s.done).delete()
      await db.sessions.update(sessionId, { finishedAt: Date.now(), restTimer: undefined })
    })
    liveStop()
    navigate(`/historico/${sessionId}`, { replace: true })
  }

  const discard = async () => {
    if (!confirm('Descartar este treino? As séries registradas e a marcação do dia serão apagadas.')) return
    await db.transaction('rw', db.sets, db.sessions, async () => {
      await db.sets.where('sessionId').equals(sessionId).delete()
      await db.sessions.delete(sessionId)
    })
    liveStop()
    navigate('/', { replace: true })
  }

  /* ---------------- navigation ---------------- */

  const fromList = (location.state as { fromList?: boolean } | null)?.fromList
  const openExercise = (uid: string) => setParams({ ex: uid }, { state: { fromList: true } })
  const backToList = () => (fromList ? navigate(-1) : setParams({}, { replace: true }))
  const goTo = (uid: string) => setParams({ ex: uid }, { replace: true, state: location.state })

  /** Buttons on the lock screen notification (always the latest handler, so it sees current data). */
  // oxlint-disable-next-line react/refs
  liveHandler.current = (a: LiveAction) => {
    if (a.type === 'rest') {
      // Reads the stored timer: several taps may arrive at once after the app was asleep.
      db.transaction('rw', db.sessions, async () => {
        const current = await db.sessions.get(sessionId)
        await db.sessions.update(sessionId, { restTimer: applyRestAction(current?.restTimer, a.seconds ?? 0, Date.now()) ?? undefined })
      })
      return
    }
    const idx = session.items.findIndex((it) => it.uid === a.uid)
    const item = session.items[idx]
    if (!item) return
    if (a.type === 'next') {
      const next = session.items[idx + 1]
      if (next) goTo(next.uid)
      return
    }
    if (a.setIndex < 0) return
    const values = { weight: a.weight ?? null, reps: a.reps ?? null }
    const k = key(a.uid, a.setIndex)
    setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([dk]) => dk !== k)))
    if (a.type === 'values') upsert(item, a.setIndex, values)
    else if (!logMap.get(k)?.done) completeSet(item, a.setIndex, values)
  }

  const totalSets = session.items.reduce((acc, it) => acc + Math.max(it.sets, 1), 0)
  const doneSets = session.items.reduce((acc, it) => acc + Math.min(doneFor(it), it.sets), 0)
  const nextUid = session.items.find((it) => doneFor(it) < it.sets)?.uid
  const openIndex = session.items.findIndex((it) => it.uid === openUid)
  const openItem = openIndex >= 0 ? session.items[openIndex] : undefined

  const restBar = rest && (
    <div className={`rest-bar ${restLeft <= 0 ? 'over' : ''}`} role="timer" aria-live="polite">
      <div className="rest-fill" style={{ width: `${Math.max(0, Math.min(1, restLeft / rest.total)) * 100}%` }} />
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRest({ ...rest, end: rest.end - 15000 })}>
        −15s
      </button>
      <span className="rest-time">
        <small>Descanso</small>
        {restLeft > 0 ? formatClock(restLeft) : 'Bora!'}
      </span>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={() => setRest({ end: rest.end + 15000, total: rest.total + 15 })}
      >
        +15s
      </button>
      <button type="button" className="btn btn-sm" onClick={() => setRest(null)}>
        Pular
      </button>
    </div>
  )

  /* ---------------- aerobic screen ---------------- */

  if (openUid === 'cardio' && session.cardio) {
    const plan = session.cardio
    const pct = Math.min(1, cardioElapsed / (plan.max * 60000))
    const elapsedMin = Math.floor(cardioElapsed / 60000)
    return (
      <>
        <header className="page-header">
          <button type="button" className="icon-btn" aria-label="Voltar para a lista" onClick={backToList}>
            ‹
          </button>
          <h1>Aeróbico</h1>
        </header>
        <main className={`page ${rest ? 'has-rest' : ''}`}>
          <CardioCard plan={plan} />

          <section className="card card-col stopwatch">
            <span className="stopwatch-time">{formatClock(cardioElapsed / 1000)}</span>
            <span className="muted small center">Meta: {cardioMinutes(plan)}</span>
            <div className="cardio-progress">
              <div style={{ width: `${pct * 100}%` }} />
              <span className="cardio-mark" style={{ left: `${(plan.min / plan.max) * 100}%` }} />
            </div>
            <div className="row-actions">
              {cardioRunning ? (
                <button
                  type="button"
                  className="btn btn-block"
                  onClick={() => setCardioClock({ startedAt: null, accumulated: cardioElapsedNow() })}
                >
                  Pausar
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={() => {
                    unlockAudio()
                    setCardioClock({ ...cardioClock, startedAt: Date.now() })
                  }}
                >
                  {cardioElapsed > 0 ? 'Continuar' : 'Iniciar cronômetro'}
                </button>
              )}
            </div>
          </section>

          <section className="card card-col">
            <span className="small muted">Aparelho</span>
            <div className="chips wrap">
              {['Bike', 'Esteira', 'Elíptico', 'Escada', 'Remo', 'Ao ar livre'].map((m) => (
                <button key={m} type="button" className={`chip ${cardioModality === m ? 'on' : ''}`} onClick={() => setCardioModality(m)}>
                  {m}
                </button>
              ))}
            </div>
            <label className="field">
              <span>Minutos feitos</span>
              <input
                className="input"
                inputMode="numeric"
                value={cardioMin}
                placeholder={String(elapsedMin || session.cardioDone?.minutes || plan.min)}
                onChange={(e) => setCardioMin(e.target.value)}
              />
            </label>
            <button type="button" className="btn btn-primary btn-block" onClick={saveCardio}>
              {session.cardioDone ? `Atualizar (${session.cardioDone.minutes} min registrados)` : 'Concluir aeróbico'}
            </button>
          </section>
          <p className="muted small">Se fez o aeróbico sem o cronômetro, é só digitar os minutos e concluir.</p>
        </main>
        {restBar}
      </>
    )
  }

  /* ---------------- exercise screen ---------------- */

  if (openItem) {
    const item = openItem
    const ex = byId.get(item.exerciseId)
    const prev = previous?.get(item.exerciseId)
    const rows = rowsFor(item)
    const next = session.items[openIndex + 1]
    const done = doneFor(item)

    return (
      <>
        <header className="page-header">
          <button type="button" className="icon-btn" aria-label="Voltar para a lista" onClick={backToList}>
            ‹
          </button>
          <h1>
            {ex?.name ?? 'Exercício'}
            <small className="muted">
              {' '}
              · {openIndex + 1} de {session.items.length}
            </small>
          </h1>
        </header>
        <main className={`page ${rest ? 'has-rest' : ''}`}>
          {ex && (
            <details className="media-details" open={done === 0}>
              <summary>Como executar</summary>
              <ExerciseMedia exercise={ex} />
              {ex.instructions && <p className="instructions small">{ex.instructions}</p>}
            </details>
          )}

          <div className="target">
            <div>
              <span className="stat-value">{item.sets}</span>
              <span className="stat-label">Séries</span>
            </div>
            <div>
              <span className="stat-value">{item.reps}</span>
              <span className="stat-label">Repetições</span>
            </div>
            <div className="target-rest">
              <span className="stat-value">{formatClock(item.restSec)}</span>
              <span className="stat-label">Descanso</span>
              <span className="target-adjust">
                <button type="button" aria-label="Diminuir descanso" onClick={() => adjustRest(item, -15)}>
                  −
                </button>
                <button type="button" aria-label="Aumentar descanso" onClick={() => adjustRest(item, 15)}>
                  +
                </button>
              </span>
            </div>
          </div>
          {item.notes && <p className="note">{item.notes}</p>}
          {session.guidance && <p className="info small">{session.guidance}</p>}
          {done === 0 ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSwapOpen(true)}>
              ⇄ Trocar exercício (aparelho indisponível ou ocupado)
            </button>
          ) : (
            <p className="muted small">Já há séries concluídas: para trocar, desmarque-as primeiro.</p>
          )}

          <section className="card card-col">
            <div className="sets">
              <div className="sets-head">
                <span>Série</span>
                <span>Anterior</span>
                <span>kg</span>
                <span>Reps</span>
                <span />
              </div>
              {Array.from({ length: rows }, (_, i) => {
                const k = key(item.uid, i)
                const log = logMap.get(k)
                const draft = drafts[k] ?? {}
                const def = defaultsFor(item, i)
                const p = prev?.[i]
                return (
                  <div key={i} className={`set-row ${log?.done ? 'done' : ''}`}>
                    <span className="set-n">{i + 1}</span>
                    <span className="set-prev">{p ? `${formatNumber(p.weight) || '0'} × ${p.reps ?? '-'}` : '—'}</span>
                    <input
                      className="input"
                      inputMode="decimal"
                      aria-label={`Carga da série ${i + 1}`}
                      value={draft.weight ?? formatNumber(log?.weight)}
                      placeholder={formatNumber(def.weight) || '0'}
                      onChange={(e) => onInput(item, i, 'weight', e.target.value)}
                    />
                    <input
                      className="input"
                      inputMode="numeric"
                      aria-label={`Repetições da série ${i + 1}`}
                      value={draft.reps ?? formatNumber(log?.reps)}
                      placeholder={formatNumber(def.reps) || '0'}
                      onChange={(e) => onInput(item, i, 'reps', e.target.value)}
                    />
                    <button
                      type="button"
                      className={`check-btn ${log?.done ? 'on' : ''}`}
                      aria-label={log?.done ? 'Desmarcar série' : 'Concluir série'}
                      aria-pressed={!!log?.done}
                      onClick={() => toggleDone(item, i)}
                    >
                      ✓
                    </button>
                  </div>
                )
              })}
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => upsert(item, rows, {})}>
              + Série
            </button>
          </section>
          <p className="muted small">
            A carga sugerida (em cinza) vem do seu último treino. Digite a carga real e toque em ✓ ao terminar cada série:
            isso monta o seu histórico.
          </p>

          {next ? (
            <button type="button" className="btn btn-primary btn-block" onClick={() => goTo(next.uid)}>
              Próximo: {byId.get(next.exerciseId)?.name ?? 'exercício'} ›
            </button>
          ) : session.cardio && !session.cardioDone ? (
            <button type="button" className="btn btn-primary btn-block" onClick={() => goTo('cardio')}>
              Próximo: Aeróbico ({cardioMinutes(session.cardio)}) ›
            </button>
          ) : (
            <button type="button" className="btn btn-primary btn-block" onClick={finish}>
              Finalizar treino
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-block" onClick={backToList}>
            Voltar para a lista
          </button>
          <Link className="small muted center" to={`/exercicios/${encodeURIComponent(item.exerciseId)}`}>
            Ver evolução de carga deste exercício ›
          </Link>
        </main>
        {restBar}
        {swapOpen && (
          <SwapPicker
            currentId={item.exerciseId}
            permanentOption={session.workoutId != null}
            onClose={() => setSwapOpen(false)}
            onPick={(id, permanent) => swapExercise(item, id, permanent)}
          />
        )}
      </>
    )
  }

  /* ---------------- list screen ---------------- */

  return (
    <>
      <header className="page-header">
        <button type="button" className="icon-btn" aria-label="Voltar" onClick={() => navigate('/')}>
          ‹
        </button>
        <h1>
          {session.workoutName}
          <small className="muted"> · {formatClock((clock - session.startedAt) / 1000)}</small>
        </h1>
        <button type="button" className="btn btn-primary btn-sm" onClick={finish}>
          Finalizar
        </button>
      </header>
      <div className="progress" aria-label={`${doneSets} de ${totalSets} séries`}>
        <div style={{ width: `${totalSets ? (doneSets / totalSets) * 100 : 0}%` }} />
      </div>

      <main className={`page ${rest ? 'has-rest' : ''}`}>
        {session.label && <p className="muted small">{session.label}</p>}
        {playlist && (
          <a className="btn btn-ghost btn-block" href={playlist} target="_blank" rel="noreferrer">
            ♪ Abrir minha playlist
          </a>
        )}
        <p className="muted small">Ordem recomendada de cima para baixo (não é obrigatória). Toque num exercício para registrar.</p>

        <ol className="cards">
          {session.items.map((item, idx) => {
            const ex = byId.get(item.exerciseId)
            const done = doneFor(item)
            const complete = done >= item.sets
            const prev = previous?.get(item.exerciseId)
            const best = prev?.reduce((m, s) => Math.max(m, s.weight ?? 0), 0)
            return (
              <li key={item.uid}>
                <button
                  type="button"
                  className={`card ex-card ${complete ? 'card-done' : ''} ${item.uid === nextUid ? 'card-next' : ''}`}
                  onClick={() => openExercise(item.uid)}
                >
                  <span className="order-num">{complete ? '✓' : idx + 1}</span>
                  <ExerciseThumb exercise={ex} size={52} />
                  <span className="card-body">
                    <span className="row-title">{ex?.name ?? 'Exercício'}</span>
                    <span className="muted small">
                      {item.sets} × {item.reps} · descanso {formatClock(item.restSec)}
                    </span>
                    {best ? <span className="small ok-text">Último: {formatNumber(best)} kg</span> : null}
                  </span>
                  <span className={`pill ${complete ? 'pill-done' : ''}`}>
                    {done}/{item.sets}
                  </span>
                </button>
              </li>
            )
          })}
          {session.cardio && (
            <li>
              <button
                type="button"
                className={`card ex-card ${session.cardioDone ? 'card-done' : ''} ${!nextUid && !session.cardioDone ? 'card-next' : ''}`}
                onClick={() => openExercise('cardio')}
              >
                <span className="order-num">{session.cardioDone ? '✓' : session.items.length + 1}</span>
                <span className="card-body">
                  <CardioCard plan={session.cardio} compact />
                </span>
                <span className={`pill ${session.cardioDone ? 'pill-done' : ''}`}>
                  {session.cardioDone ? `${session.cardioDone.minutes} min` : 'a fazer'}
                </span>
              </button>
            </li>
          )}
        </ol>

        {session.notes && <p className="info">{session.notes}</p>}

        <button type="button" className="btn btn-primary btn-block" onClick={finish}>
          Finalizar treino
        </button>
        <button type="button" className="btn btn-danger-ghost btn-block" onClick={discard}>
          Descartar treino
        </button>
      </main>
      {restBar}
    </>
  )
}
