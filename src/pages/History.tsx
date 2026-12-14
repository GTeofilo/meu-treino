import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '../components/PageHeader'
import { db, type Session } from '../db'
import { dayKey, startOfWeek } from '../session'
import { formatDateLong, formatDuration, formatNumber } from '../utils'
import { useNow } from '../hooks'

const monthFmt = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' })

/** Consecutive weeks (ending this week or last) with at least one workout. */
function weekStreak(sessions: Session[], now: number): number {
  const weeks = new Set(sessions.map((s) => startOfWeek(s.startedAt).getTime()))
  const cursor = startOfWeek(now)
  if (!weeks.has(cursor.getTime())) cursor.setDate(cursor.getDate() - 7)
  let n = 0
  while (weeks.has(cursor.getTime())) {
    n++
    cursor.setDate(cursor.getDate() - 7)
  }
  return n
}

function TrainingCalendar({ sessions }: { sessions: Session[] }) {
  const now = useNow(60_000)
  const [month, setMonth] = useState(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })
  const byDay = new Map<string, Session[]>()
  for (const s of sessions) byDay.set(dayKey(s.startedAt), [...(byDay.get(dayKey(s.startedAt)) ?? []), s])

  const first = new Date(month)
  const offset = (first.getDay() + 6) % 7 // Monday first
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const cells: (Date | null)[] = [
    ...Array.from({ length: offset }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1)),
  ]
  const trainedThisMonth = cells.filter((d) => d && byDay.has(dayKey(d.getTime()))).length
  const today = dayKey(now)
  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1))

  return (
    <section className="card card-col calendar">
      <div className="cal-head">
        <button type="button" className="icon-btn" aria-label="Mês anterior" onClick={() => shift(-1)}>
          ‹
        </button>
        <span className="cal-title">{monthFmt.format(month).replace(/^./, (ch) => ch.toUpperCase())}</span>
        <button type="button" className="icon-btn" aria-label="Próximo mês" onClick={() => shift(1)}>
          ›
        </button>
      </div>
      <div className="cal-grid">
        {['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((d, i) => (
          <span key={i} className="cal-dow">
            {d}
          </span>
        ))}
        {cells.map((d, i) => {
          if (!d) return <span key={i} />
          const k = dayKey(d.getTime())
          const list = byDay.get(k)
          return (
            <span
              key={i}
              className={`cal-day ${list ? 'on' : ''} ${k === today ? 'today' : ''}`}
              title={list?.map((s) => s.workoutName).join(', ')}
            >
              {d.getDate()}
            </span>
          )
        })}
      </div>
      <p className="small muted center">
        {trainedThisMonth} dia{trainedThisMonth === 1 ? '' : 's'} de treino neste mês
      </p>
    </section>
  )
}

export function History() {
  const now = useNow(60_000)
  const data = useLiveQuery(async () => {
    const all = await db.sessions.orderBy('startedAt').reverse().toArray()
    const finished = all.filter((s) => s.finishedAt).slice(0, 100)
    const sets = await db.sets
      .where('sessionId')
      .anyOf(finished.map((s) => s.id!))
      .toArray()
    return {
      all,
      list: finished.map((s) => {
        const mine = sets.filter((x) => x.sessionId === s.id && x.done)
        return {
          session: s,
          sets: mine.length,
          volume: mine.reduce((acc, x) => acc + (x.weight ?? 0) * (x.reps ?? 0), 0),
        }
      }),
    }
  }, [])

  const days = data ? new Set(data.all.map((s) => dayKey(s.startedAt))).size : 0
  const streak = data ? weekStreak(data.all, now) : 0
  const weekStart = startOfWeek(now).getTime()
  const cardioWeek = data?.all.filter((s) => s.startedAt >= weekStart).reduce((acc, s) => acc + (s.cardioDone?.minutes ?? 0), 0) ?? 0

  return (
    <>
      <PageHeader title="Histórico" />
      <main className="page">
        {data && (
          <>
            <div className="stats">
              <div>
                <span className="stat-value">{days}</span>
                <span className="stat-label">Dias treinados</span>
              </div>
              <div>
                <span className="stat-value">{streak}</span>
                <span className="stat-label">Semanas seguidas</span>
              </div>
              <div>
                <span className="stat-value">{cardioWeek} min</span>
                <span className="stat-label">Aeróbico na semana</span>
              </div>
            </div>
            <TrainingCalendar sessions={data.all} />
          </>
        )}

        <h2 className="section-title">Treinos</h2>
        {data?.list.length === 0 && (
          <div className="empty-state">
            <p>Nenhum treino finalizado ainda.</p>
            <p className="muted">Ao iniciar um treino o dia fica marcado. Ao finalizar, ele aparece aqui com as cargas.</p>
          </div>
        )}
        <ul className="cards">
          {data?.list.map(({ session: s, sets, volume }) => (
            <li key={s.id}>
              <Link className="card" to={`/historico/${s.id}`}>
                <span className="card-body">
                  <span className="card-title">{s.workoutName}</span>
                  <span className="muted small">{formatDateLong(s.startedAt)}</span>
                  {s.label && <span className="small ok-text">{s.label}</span>}
                  <span className="muted small">
                    {formatDuration(s.finishedAt! - s.startedAt)} · {sets} séries · {formatNumber(Math.round(volume))} kg de volume
                    {s.cardioDone ? ` · ${s.cardioDone.minutes} min de aeróbico` : ''}
                  </span>
                </span>
                <span className="chev">›</span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </>
  )
}
