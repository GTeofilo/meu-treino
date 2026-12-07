import Dexie from 'dexie'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useParams } from 'react-router-dom'
import { ExerciseMedia } from '../components/ExerciseMedia'
import { LineChart } from '../components/LineChart'
import { PageHeader } from '../components/PageHeader'
import { db, type SetLog } from '../db'
import { formatDate, formatNumber } from '../utils'

/** Epley estimate of the one-rep max. */
const e1rm = (w: number, r: number) => (r <= 1 ? w : w * (1 + r / 30))

export function ExerciseDetail() {
  const id = decodeURIComponent(useParams().id ?? '')
  const exercise = useLiveQuery(() => db.exercises.get(id), [id])

  const history = useLiveQuery(async () => {
    const sets = await db.sets
      .where('[exerciseId+at]')
      .between([id, Dexie.minKey], [id, Dexie.maxKey])
      .filter((s) => s.done)
      .toArray()
    const sessions = new Map(
      (await db.sessions.bulkGet([...new Set(sets.map((s) => s.sessionId))]))
        .filter((s) => s?.finishedAt)
        .map((s) => [s!.id!, s!]),
    )
    const bySession = new Map<number, SetLog[]>()
    for (const s of sets) {
      if (!sessions.has(s.sessionId)) continue
      bySession.set(s.sessionId, [...(bySession.get(s.sessionId) ?? []), s])
    }
    return [...bySession.entries()]
      .map(([sid, list]) => ({
        session: sessions.get(sid)!,
        sets: list.sort((a, b) => a.setIndex - b.setIndex),
        maxWeight: Math.max(...list.map((s) => s.weight ?? 0)),
      }))
      .sort((a, b) => a.session.startedAt - b.session.startedAt)
  }, [id])

  if (exercise === null) {
    return (
      <>
        <PageHeader title="Exercício" back />
        <main className="page">
          <p className="empty">Exercício não encontrado.</p>
        </main>
      </>
    )
  }
  if (!exercise) return null

  const allSets = history?.flatMap((h) => h.sets) ?? []
  const best = allSets.reduce((m, s) => Math.max(m, s.weight ?? 0), 0)
  const bestE1rm = allSets.reduce((m, s) => Math.max(m, e1rm(s.weight ?? 0, s.reps ?? 0)), 0)
  const last = history?.[history.length - 1]

  return (
    <>
      <PageHeader
        title={exercise.name}
        back
        actions={
          <Link className="btn btn-ghost btn-sm" to={`/exercicios/${encodeURIComponent(id)}/editar`}>
            Editar
          </Link>
        }
      />
      <main className="page">
        <ExerciseMedia exercise={exercise} />
        <p className="muted">
          {exercise.group}
          {exercise.equipment ? ` · ${exercise.equipment}` : ''}
        </p>
        {exercise.instructions && (
          <section>
            <h2 className="section-title">Como executar</h2>
            <p className="instructions">{exercise.instructions}</p>
          </section>
        )}

        <section>
          <h2 className="section-title">Histórico de carga</h2>
          {history && history.length === 0 && (
            <p className="empty">Nenhuma série registrada ainda. Faça um treino com este exercício para ver a evolução.</p>
          )}
          {history && history.length > 0 && (
            <>
              <div className="stats">
                <div>
                  <span className="stat-value">{formatNumber(best)} kg</span>
                  <span className="stat-label">Recorde</span>
                </div>
                <div>
                  <span className="stat-value">{formatNumber(Math.round(bestE1rm))} kg</span>
                  <span className="stat-label">1RM estimado</span>
                </div>
                <div>
                  <span className="stat-value">{last ? formatNumber(last.maxWeight) : '-'} kg</span>
                  <span className="stat-label">Último treino</span>
                </div>
              </div>
              {history.length > 1 && (
                <div className="card">
                  <LineChart points={history.map((h) => ({ x: h.session.startedAt, y: h.maxWeight }))} />
                </div>
              )}
              <ul className="list">
                {[...history].reverse().map((h) => (
                  <li key={h.session.id} className="history-row">
                    <Link to={`/historico/${h.session.id}`} className="history-date">
                      {formatDate(h.session.startedAt)}
                      {h.session.label && <small>{h.session.label.split(" · ").slice(1).join(" · ")}</small>}
                    </Link>
                    <span className="set-chips">
                      {h.sets.map((s) => (
                        <span key={s.id} className={`set-chip ${s.weight === best ? 'pr' : ''}`}>
                          {formatNumber(s.weight) || '0'}×{s.reps ?? '-'}
                        </span>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </main>
    </>
  )
}
