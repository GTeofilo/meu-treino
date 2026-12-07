import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { ExerciseThumb } from '../components/ExerciseMedia'
import { CardioCard } from '../components/CardioCard'
import { PageHeader } from '../components/PageHeader'
import { SwapPicker } from '../components/SwapPicker'
import { db } from '../db'
import { lastSets, startSession } from '../session'
import { formatClock, formatNumber } from '../utils'

export function WorkoutView() {
  const workoutId = Number(useParams().id)
  const navigate = useNavigate()
  const workout = useLiveQuery(() => db.workouts.get(workoutId), [workoutId])
  const program = useLiveQuery(
    async () => (workout?.programId != null ? db.programs.get(workout.programId) : undefined),
    [workout?.programId],
  )
  const active = useLiveQuery(() => db.sessions.filter((s) => !s.finishedAt).first(), [])
  const exercises = useLiveQuery(() => db.exercises.toArray(), [])
  const byId = useMemo(() => new Map(exercises?.map((e) => [e.id, e])), [exercises])
  const [swapUid, setSwapUid] = useState<string | null>(null)
  const last = useLiveQuery(async () => (workout ? lastSets(workout.items.map((i) => i.exerciseId)) : undefined), [workout])

  if (workout === null) return <Navigate to="/" replace />
  if (!workout) return null

  const runningThis = active?.workoutId === workoutId
  const swapItem = workout.items.find((i) => i.uid === swapUid)
  const swap = async (exerciseId: string) => {
    await db.workouts.update(workoutId, {
      items: workout.items.map((i) => (i.uid === swapUid ? { ...i, exerciseId } : i)),
    })
    setSwapUid(null)
  }
  const start = async () => {
    if (active) return navigate(`/sessao/${active.id}`)
    const id = await startSession(workout)
    navigate(`/sessao/${id}`)
  }

  return (
    <>
      <PageHeader
        title={workout.letter ? `${workout.name} · ${workout.focus}` : workout.name}
        back="/"
        actions={
          <Link className="btn btn-ghost btn-sm" to={`/treinos/${workoutId}/editar`}>
            Editar
          </Link>
        }
      />
      <main className="page has-cta">
        {program && <p className="muted small">{program.label}</p>}
        {workout.guidance && <p className="info">{workout.guidance}</p>}

        <h2 className="section-title">Ordem recomendada</h2>
        <ol className="cards">
          {workout.items.map((it, idx) => {
            const ex = byId.get(it.exerciseId)
            const l = last?.get(it.exerciseId)
            return (
              <li key={it.uid} className="card ex-card swap-wrap">
                <Link className="ex-link" to={`/exercicios/${encodeURIComponent(it.exerciseId)}`}>
                  <span className="order-num">{idx + 1}</span>
                  <ExerciseThumb exercise={ex} size={52} />
                  <span className="card-body">
                    <span className="row-title">{ex?.name ?? 'Exercício'}</span>
                    <span className="muted small">
                      {it.sets} × {it.reps} · descanso {formatClock(it.restSec)}
                    </span>
                    {l && <span className="small ok-text">Último: {formatNumber(l.weight) || '0'} kg × {l.reps ?? '-'}</span>}
                    {it.notes && <span className="muted small">{it.notes}</span>}
                  </span>
                </Link>
                <button type="button" className="swap-btn" aria-label={`Trocar ${ex?.name ?? 'exercício'}`} onClick={() => setSwapUid(it.uid)}>
                  ⇄<span>Trocar</span>
                </button>
              </li>
            )
          })}
        </ol>
        {workout.cardio && <CardioCard plan={workout.cardio} />}
        {workout.notes && <p className="info">{workout.notes}</p>}
        <p className="muted small center">Sem o aparelho na sua academia? Toque em ⇄ Trocar para escolher outro exercício do mesmo músculo.</p>
        {workout.items.length === 0 && <p className="empty">Nenhum exercício. Toque em Editar para adicionar.</p>}
      </main>

      <div className="bottom-cta">
        <button
          type="button"
          className="btn btn-primary btn-block btn-lg"
          disabled={workout.items.length === 0 || (!!active && !runningThis)}
          onClick={start}
        >
          {runningThis ? 'Continuar treino' : 'Iniciar treino'}
        </button>
        {active && !runningThis && (
          <Link className="small muted center" to={`/sessao/${active.id}`}>
            Há outro treino em andamento ({active.workoutName}). Toque para continuar.
          </Link>
        )}
      </div>
      {swapItem && <SwapPicker currentId={swapItem.exerciseId} onClose={() => setSwapUid(null)} onPick={(id) => swap(id)} />}
    </>
  )
}
