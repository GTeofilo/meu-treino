import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ExerciseThumb } from '../components/ExerciseMedia'
import { PageHeader } from '../components/PageHeader'
import { db } from '../db'
import { formatDateLong, formatDuration, formatNumber } from '../utils'

export function SessionDetail() {
  const sessionId = Number(useParams().id)
  const navigate = useNavigate()
  const session = useLiveQuery(() => db.sessions.get(sessionId), [sessionId])
  const sets = useLiveQuery(() => db.sets.where('sessionId').equals(sessionId).filter((s) => s.done).toArray(), [sessionId])
  const exercises = useLiveQuery(() => db.exercises.toArray(), [])
  const byId = useMemo(() => new Map(exercises?.map((e) => [e.id, e])), [exercises])

  if (session === null) {
    return (
      <>
        <PageHeader title="Treino" back="/historico" />
        <main className="page">
          <p className="empty">Treino não encontrado.</p>
        </main>
      </>
    )
  }
  if (!session || !sets) return null

  const remove = async () => {
    if (!confirm('Excluir este treino do histórico? As cargas registradas nele serão apagadas.')) return
    await db.transaction('rw', db.sets, db.sessions, async () => {
      await db.sets.where('sessionId').equals(sessionId).delete()
      await db.sessions.delete(sessionId)
    })
    navigate('/historico', { replace: true })
  }

  // Keep the workout order; include exercises logged but no longer in the snapshot.
  const uids = [...session.items.map((i) => i.uid), ...sets.map((s) => s.itemUid)].filter(
    (u, i, arr) => arr.indexOf(u) === i,
  )
  const blocks = uids
    .map((u) => ({
      exerciseId: session.items.find((i) => i.uid === u)?.exerciseId ?? sets.find((s) => s.itemUid === u)?.exerciseId ?? '',
      sets: sets.filter((s) => s.itemUid === u).sort((a, b) => a.setIndex - b.setIndex),
    }))
    .filter((b) => b.sets.length > 0)

  const volume = sets.reduce((acc, s) => acc + (s.weight ?? 0) * (s.reps ?? 0), 0)

  return (
    <>
      <PageHeader title={session.workoutName} back="/historico" />
      <main className="page">
        {session.label && <p className="small ok-text">{session.label}</p>}
        <p className="muted">
          {formatDateLong(session.startedAt)}
          {session.finishedAt ? ` · ${formatDuration(session.finishedAt - session.startedAt)}` : ''}
        </p>
        <div className="stats">
          <div>
            <span className="stat-value">{blocks.length}</span>
            <span className="stat-label">Exercícios</span>
          </div>
          <div>
            <span className="stat-value">{sets.length}</span>
            <span className="stat-label">Séries</span>
          </div>
          <div>
            <span className="stat-value">{formatNumber(Math.round(volume))}</span>
            <span className="stat-label">Volume (kg)</span>
          </div>
        </div>

        <ul className="cards">
          {blocks.map((b, i) => {
            const ex = byId.get(b.exerciseId)
            return (
              <li key={i} className="card card-col">
                <Link className="item-head" to={`/exercicios/${encodeURIComponent(b.exerciseId)}`}>
                  <ExerciseThumb exercise={ex} />
                  <span className="row-main">
                    <span className="row-title">{ex?.name ?? 'Exercício removido'}</span>
                    <span className="row-sub">ver evolução ›</span>
                  </span>
                </Link>
                <span className="set-chips">
                  {b.sets.map((s) => (
                    <span key={s.id} className="set-chip">
                      {formatNumber(s.weight) || '0'} kg × {s.reps ?? '-'}
                    </span>
                  ))}
                </span>
              </li>
            )
          })}
        </ul>
        {session.cardioDone && (
          <p className="info">
            Aeróbico: {session.cardioDone.minutes} min{session.cardioDone.modality ? ` (${session.cardioDone.modality})` : ''}
            {session.cardio ? ` · meta ${session.cardio.min}–${session.cardio.max} min` : ''}
          </p>
        )}
        {blocks.length === 0 && <p className="empty">Nenhuma série registrada neste treino.</p>}

        <button type="button" className="btn btn-danger-ghost btn-block" onClick={remove}>
          Excluir do histórico
        </button>
      </main>
    </>
  )
}
