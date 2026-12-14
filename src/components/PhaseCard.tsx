import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { db, type Program } from '../db'
import { nextStep, phaseDurationLabel, phaseEnd, phaseMinSessions, sessionsPerWeekMin } from '../programs'
import { dayKey } from '../session'
import { formatDate } from '../utils'
import { useNow } from '../hooks'

const DAY = 86400000
const isWeekday = (ts: number) => {
  const d = new Date(ts).getDay()
  return d >= 1 && d <= 5
}

/** Monday–Friday days from tomorrow until `end` (inclusive of the end day). */
function weekdaysLeft(from: number, end: number) {
  let n = 0
  const d = new Date(from)
  d.setHours(12, 0, 0, 0)
  for (d.setDate(d.getDate() + 1); d.getTime() <= end; d.setDate(d.getDate() + 1)) if (isWeekday(d.getTime())) n++
  return n
}

/**
 * Progress of the current phase: calendar time (weekends and missed days count) and the
 * minimum number of sessions to move on (only Monday–Friday sessions count).
 */
export function PhaseCard({ program }: { program: Program }) {
  const now = useNow(60_000)
  const start = program.phaseStart ?? program.createdAt
  const end = phaseEnd(program.goal, program.level, start)
  const min = phaseMinSessions(program.goal, program.split, program.level, start)

  const done = useLiveQuery(async () => {
    const sessions = await db.sessions.where('startedAt').aboveOrEqual(start).toArray()
    const days = new Set<string>()
    let today = false
    for (const s of sessions) {
      if (!s.finishedAt || s.programId == null) continue
      if (dayKey(s.startedAt) === dayKey(Date.now())) today = true
      if (isWeekday(s.startedAt)) days.add(dayKey(s.startedAt))
    }
    return { count: days.size, today }
  }, [start])

  if (!done) return null
  const totalDays = Math.round((end - start) / DAY)
  const elapsed = Math.min(totalDays, Math.max(0, Math.floor((now - start) / DAY)))
  const timeOver = now >= end
  const minOk = done.count >= min
  const reachable = done.count + weekdaysLeft(now, end) >= min
  const next = nextStep(program.goal, program.split, program.level)
  const isCycle = program.level >= 2 && program.goal !== 'adaptacao'

  const restartCycle = () => db.programs.update(program.id!, { phaseStart: Date.now() })

  return (
    <section className={`card card-col phase ${timeOver && minOk ? 'phase-done' : ''}`}>
      <div className="phase-head">
        <span className="card-title">{isCycle ? 'Ciclo atual' : 'Fase atual'}</span>
        <span className="muted small">{phaseDurationLabel(program.goal, program.level)}</span>
      </div>

      <div className="phase-row">
        <span className="small">Prazo</span>
        <span className="small muted">
          {timeOver ? `terminou em ${formatDate(end)}` : `dia ${elapsed + 1} de ${totalDays} · até ${formatDate(end)}`}
        </span>
      </div>
      <div className="phase-bar">
        <div style={{ width: `${(elapsed / totalDays) * 100}%` }} />
      </div>

      <div className="phase-row">
        <span className="small">Treinos válidos (seg a sex)</span>
        <span className={`small ${minOk ? 'ok-text' : 'muted'}`}>
          {done.count} de {min}
        </span>
      </div>
      <div className="phase-bar phase-bar-sessions">
        <div style={{ width: `${Math.min(1, done.count / min) * 100}%` }} />
      </div>

      {timeOver && minOk ? (
        <>
          <p className="small ok-text">✓ {next.text}</p>
          <div className="row-actions">
            {isCycle && (
              <button type="button" className="btn btn-primary btn-sm" onClick={restartCycle}>
                Recomeçar ciclo
              </button>
            )}
            <Link className={`btn btn-sm ${isCycle ? 'btn-ghost' : 'btn-primary'}`} to={next.to}>
              {next.button}
            </Link>
          </div>
        </>
      ) : timeOver ? (
        <p className="small warn-text">
          O prazo acabou, mas faltam {min - done.count} treino{min - done.count === 1 ? '' : 's'} para o mínimo. Continue nesta fase até
          completar.
        </p>
      ) : minOk ? (
        <p className="small ok-text">✓ Mínimo atingido. Continue até {formatDate(end)} para fechar a fase.</p>
      ) : !reachable ? (
        <p className="small warn-text">
          Mesmo treinando todos os dias úteis, não dá mais para chegar ao mínimo no prazo: a fase vai se estender até você completar os
          treinos.
        </p>
      ) : (
        <p className="muted small">
          Meta: pelo menos {sessionsPerWeekMin(program.split)} treinos por semana de segunda a sexta. Dias sem treino também contam no prazo;
          treinos de sábado e domingo não entram no mínimo.
        </p>
      )}
    </section>
  )
}
