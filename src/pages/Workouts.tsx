import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { PageHeader } from '../components/PageHeader'
import { PhaseCard } from '../components/PhaseCard'
import { db, type Workout } from '../db'
import { SPLITS } from '../programs'
import { dayKey, startOfWeek } from '../session'
import { relativeDays } from '../utils'
import { useNow } from '../hooks'

const WEEKDAYS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D']

function WeekStrip() {
  const now = useNow(60_000)
  const monday = startOfWeek(now)
  const mondayTs = monday.getTime()
  const days = useLiveQuery(async () => {
    const sessions = await db.sessions.where('startedAt').aboveOrEqual(mondayTs).toArray()
    return {
      set: new Set(sessions.map((s) => dayKey(s.startedAt))),
      cardio: sessions.reduce((acc, s) => acc + (s.cardioDone?.minutes ?? 0), 0),
    }
  }, [mondayTs])
  const todayKey = dayKey(now)
  const count = days?.set.size ?? 0

  return (
    <Link to="/historico" className="card week">
      <span className="week-title">
        Esta semana
        <strong>
          {count} treino{count === 1 ? '' : 's'}
          {days?.cardio ? ` · ${days.cardio} min de aeróbico` : ''}
        </strong>
      </span>
      <span className="week-days">
        {WEEKDAYS.map((label, i) => {
          const d = new Date(monday)
          d.setDate(monday.getDate() + i)
          const key = dayKey(d.getTime())
          return (
            <span key={i} className={`day ${days?.set.has(key) ? 'on' : ''} ${key === todayKey ? 'today' : ''}`}>
              {label}
            </span>
          )
        })}
      </span>
    </Link>
  )
}

function WorkoutCard({ w, last, next }: { w: Workout; last?: number; next?: boolean }) {
  return (
    <li>
      <Link className={`card ${next ? 'card-next' : ''}`} to={`/treinos/${w.id}`}>
        <span className="letter">{w.letter ?? w.name.charAt(0).toUpperCase()}</span>
        <span className="card-body">
          <span className="card-title">{w.focus ?? w.name}</span>
          <span className="muted small">
            {w.items.length} exercício{w.items.length === 1 ? '' : 's'}
            {last ? ` · último: ${relativeDays(last)}` : ' · ainda não feito'}
          </span>
        </span>
        {next && <span className="badge badge-rec">Próximo</span>}
        <span className="chev">›</span>
      </Link>
    </li>
  )
}

export function Workouts() {
  // null = no active program; undefined = still loading
  const program = useLiveQuery(async () => {
    try {
      return (await db.programs.filter((p) => !!p.active).first()) ?? null
    } catch {
      return null
    }
  }, [])
  const workouts = useLiveQuery(() => db.workouts.orderBy('order').toArray(), [])
  const active = useLiveQuery(() => db.sessions.filter((s) => !s.finishedAt).first(), [])
  const lastDone = useLiveQuery(async () => {
    const map = new Map<number, number>()
    let lastProgramWorkout: number | undefined
    await db.sessions
      .orderBy('startedAt')
      .reverse()
      .each((s) => {
        if (!s.finishedAt || s.workoutId == null) return
        if (!map.has(s.workoutId)) map.set(s.workoutId, s.startedAt)
        if (lastProgramWorkout == null && s.programId != null && s.programId === program?.id) lastProgramWorkout = s.workoutId
      })
    return { map, lastProgramWorkout }
  }, [program?.id])

  const programWorkouts = (workouts ?? []).filter((w) => program && w.programId === program.id)
  const custom = (workouts ?? []).filter((w) => w.programId == null)
  const lastIdx = programWorkouts.findIndex((w) => w.id === lastDone?.lastProgramWorkout)
  const nextId = programWorkouts.length ? programWorkouts[(lastIdx + 1) % programWorkouts.length].id : undefined
  const split = program && SPLITS.find((s) => s.id === program.split)

  return (
    <>
      <PageHeader title="Meus treinos" />
      <main className="page">
        {active && (
          <Link className="banner" to={`/sessao/${active.id}`}>
            <span>
              <strong>{active.workoutName}</strong> em andamento
            </span>
            <span>Continuar ›</span>
          </Link>
        )}

        <WeekStrip />

        {program ? (
          <section className="program home-section">
            <div className="program-head">
              <div>
                <h2 className="program-title">{program.label}</h2>
                {split && <p className="muted small">{split.days}</p>}
              </div>
              <div className="page-actions">
                <Link className="btn btn-ghost btn-sm" to={`/programas/${program.goal}/${program.split}`}>
                  Trocar
                </Link>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={async () => {
                    if (
                      !confirm(
                        `Encerrar o programa ${program.label}?\n\nEle sai da tela inicial, mas nada é apagado: o histórico de cargas e de dias treinados continua guardado.`,
                      )
                    )
                      return
                    // Only deactivate: its workouts and sessions stay in the database.
                    await db.programs.update(program.id!, { active: 0 })
                  }}
                >
                  Encerrar
                </button>
              </div>
            </div>
            <PhaseCard program={program} />
            <p className="muted small">Ordem sugerida: siga a sequência das letras. O próximo treino fica em destaque.</p>
            <ul className="cards">
              {programWorkouts.map((w) => (
                <WorkoutCard key={w.id} w={w} last={lastDone?.map.get(w.id!)} next={w.id === nextId} />
              ))}
            </ul>
          </section>
        ) : (
          <Link className="card cta" to="/programas">
            <span className="card-body">
              <span className="card-title">Escolher um treino pronto</span>
              <span className="muted small">
                Escolha o objetivo (hipertrofia, emagrecimento, força…), a divisão (A, AB, ABC…) e o seu nível.
              </span>
            </span>
            <span className="chev">›</span>
          </Link>
        )}

        <section className="home-section">
          <div className="section-row">
            <h2 className="section-title">Novo treino</h2>
            <Link className="btn btn-ghost btn-sm" to="/treinos/novo">
              + Novo
            </Link>
          </div>
          {custom.length === 0 ? (
            <Link className="card card-empty" to="/treinos/novo">
              <span className="letter">+</span>
              <span className="card-body">
                <span className="card-title">Montar meu treino</span>
                <span className="muted small">Escolha os exercícios do seu jeito.</span>
              </span>
              <span className="chev">›</span>
            </Link>
          ) : (
            <ul className="cards">
              {custom.map((w) => (
                <WorkoutCard key={w.id} w={w} last={lastDone?.map.get(w.id!)} />
              ))}
            </ul>
          )}
        </section>

        {program && (
          <Link className="btn btn-ghost btn-block" to="/programas">
            Ver outros treinos prontos
          </Link>
        )}
      </main>
    </>
  )
}
