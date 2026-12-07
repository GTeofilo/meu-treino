import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { PageHeader } from '../components/PageHeader'
import { db } from '../db'
import {
  FIT_LABEL,
  GOALS,
  levelInfo,
  levelsFor,
  SPLITS,
  buildProgram,
  cardioMinutes,
  fitFor,
  levelSummary,
  phaseDurationLabel,
  phaseEnd,
  phaseMinSessions,
  programLabel,
  type Fit,
  type GoalId,
  type Level,
  type SplitId,
} from '../programs'


function FitBadge({ fit }: { fit: Fit }) {
  return <span className={`badge badge-${fit}`}>{FIT_LABEL[fit]}</span>
}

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

/** Step 1: goal. */
export function GoalStep() {
  return (
    <>
      <PageHeader title="Treinos prontos" back="/" />
      <main className="page">
        <p className="step">Passo 1 de 3 · Qual é o seu objetivo?</p>
        <ul className="cards">
          {GOALS.map((g) => (
            <li key={g.id}>
              <Link className="card choice" to={`/programas/${g.id}`}>
                <span className="card-body">
                  <span className="card-title">{g.name}</span>
                  <span className="muted small">{g.description}</span>
                </span>
                <span className="chev">›</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="muted small">
          Os treinos seguem as diretrizes do American College of Sports Medicine (ACSM) para treinamento resistido. Se
          você tem lesão, dor ou alguma condição de saúde, converse com um médico ou profissional de educação física antes
          de começar.
        </p>
      </main>
    </>
  )
}

/** Step 2: split. */
export function SplitStep() {
  const goalId = useParams().goal as GoalId
  const goal = GOALS.find((g) => g.id === goalId)
  if (!goal) return <Navigate to="/programas" replace />

  return (
    <>
      <PageHeader title={goal.name} back="/programas" />
      <main className="page">
        <p className="step">Passo 2 de 3 · Escolha a divisão do treino</p>
        <ul className="cards">
          {SPLITS.filter((s) => levelsFor(goalId).some((l) => fitFor(goalId, s.id, l) !== 'no')).map((s) => {
            const rec = levelsFor(goalId).filter((l) => fitFor(goalId, s.id, l) === 'rec').map((l) => levelInfo(goalId, l).name)
            const ok = levelsFor(goalId).filter((l) => fitFor(goalId, s.id, l) === 'ok').map((l) => levelInfo(goalId, l).name)
            return (
              <li key={s.id}>
                <Link className="card choice" to={`/programas/${goalId}/${s.id}`}>
                  <span className="split-letters">{s.id}</span>
                  <span className="card-body">
                    <span className="card-title">{s.name}</span>
                    <span className="small">{s.days}</span>
                    <span className="muted small">{s.description}</span>
                    <span className={`small ${rec.length ? 'ok-text' : 'warn-text'}`}>
                      {rec.length === 0
                        ? ok.length
                          ? `Possível para: ${ok.join(', ')}`
                          : `Não recomendado para ${goal.name.toLowerCase()}`
                        : goalId === 'adaptacao' && rec.length === levelsFor(goalId).length
                          ? 'Recomendado para quem está começando ou voltando'
                          : `Recomendado para: ${rec.join(', ')}`}
                    </span>
                  </span>
                  <span className="chev">›</span>
                </Link>
              </li>
            )
          })}
        </ul>
      </main>
    </>
  )
}

/** Step 3: level, with the time-at-the-gym requirement and a preview of the workouts. */
export function LevelStep() {
  const { goal: goalParam, split: splitParam } = useParams()
  const goalId = goalParam as GoalId
  const splitId = splitParam as SplitId
  const goal = GOALS.find((g) => g.id === goalId)
  const split = SPLITS.find((s) => s.id === splitId)
  const navigate = useNavigate()
  const [open, setOpen] = useState<Level | null>(null)
  const [busy, setBusy] = useState(false)

  const exercises = useLiveQuery(() => db.exercises.toArray(), [])
  const names = useMemo(() => new Map(exercises?.map((e) => [e.id, e.name])), [exercises])
  const active = useLiveQuery(async () => {
    try {
      return await db.programs.filter((p) => !!p.active).first()
    } catch {
      return undefined
    }
  }, [])

  if (!goal || !split) return <Navigate to="/programas" replace />
  // Split not suited to this goal at any level (e.g. old link): back to the split list.
  if (!levelsFor(goalId).some((l) => fitFor(goalId, splitId, l) !== 'no')) return <Navigate to={`/programas/${goalId}`} replace />

  const adopt = async (level: Level) => {
    const label = programLabel(goalId, splitId, level)
    if (active && !confirm(`Substituir o programa atual (${active.label}) por ${label}?\n\nO histórico de cargas e de dias treinados é mantido.`)) return
    setBusy(true)
    try {
      await Promise.race([
        adoptProgram(goalId, splitId, level),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('o banco de dados não respondeu em 10 s. Feche o app por completo e abra de novo.')), 10000),
        ),
      ])
      navigate('/', { replace: true })
    } catch (e) {
      console.error(e)
      const err = e as { name?: string; message?: string }
      alert(`Não foi possível ativar o treino.

Detalhe: ${err?.name ?? ''} ${err?.message ?? String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title={`${split.id} · ${goal.name}`} back={`/programas/${goalId}`} />
      <main className="page">
        <p className="step">{goalId === 'adaptacao' ? 'Passo 3 de 3 · De onde você está começando?' : 'Passo 3 de 3 · Escolha o nível'}</p>
        <p className="muted small">{split.days}</p>

        {levelsFor(goalId)
          .filter((level) => fitFor(goalId, splitId, level) !== 'no')
          .map((level) => {
          const lv = levelInfo(goalId, level)
          const fit = fitFor(goalId, splitId, level)
          const sum = levelSummary(goalId, level)
          const preview = open === level ? buildProgram(goalId, splitId, level) : null
          return (
            <section key={level} className={`card card-col level-card ${fit === 'no' ? 'dim' : ''}`}>
              <div className="level-head">
                <h2 className="card-title">{lv.name}</h2>
                <FitBadge fit={fit} />
              </div>

              <div className="warn">
                <strong>{lv.heading}</strong>
                <span>{lv.requirement}</span>
              </div>

              <dl className="rx">
                <dt>Multiarticulares</dt>
                <dd>{sum.compound}</dd>
                <dt>Isolados</dt>
                <dd>{sum.isolation}</dd>
                <dt>Intensidade</dt>
                <dd>{sum.effort}</dd>
                <dt>Aeróbico</dt>
                <dd>
                  {cardioMinutes(sum.cardio)} · {sum.cardio.intensity.toLowerCase()} · {sum.cardio.frequency.toLowerCase()}
                  <br />
                  <span className="muted">{sum.cardio.weekly}</span>
                </dd>
                <dt>Duração</dt>
                <dd>
                  {phaseDurationLabel(goalId, level)}
                  <br />
                  <span className="muted">
                    Mínimo de {phaseMinSessions(goalId, splitId, level)} treinos de segunda a sexta {level === 2 && goalId !== 'adaptacao' ? 'por ciclo' : 'para avançar de fase'}.
                  </span>
                </dd>
              </dl>

              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(open === level ? null : level)}>
                {open === level ? 'Ocultar exercícios' : 'Ver exercícios'}
              </button>

              {preview && (
                <div className="preview">
                  {preview.map((w) => (
                    <div key={w.letter}>
                      <h3 className="preview-title">
                        <span className="letter sm">{w.letter}</span> {w.focus}
                      </h3>
                      <ol className="preview-list">
                        {w.items.map((it) => (
                          <li key={it.uid}>
                            <span>{names.get(it.exerciseId) ?? it.exerciseId}</span>
                            <span className="muted">
                              {it.sets} × {it.reps}
                            </span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  ))}
                </div>
              )}

              {fit === 'no' && (
                <p className="warn-text small">
                  Esta combinação não é a mais indicada para este nível e objetivo. Veja as divisões marcadas como
                  recomendadas.
                </p>
              )}
              <button
                type="button"
                className={`btn btn-block ${fit === 'no' ? 'btn-ghost' : 'btn-primary'}`}
                disabled={busy}
                onClick={() => adopt(level)}
              >
                Usar este treino
              </button>
            </section>
          )
        })}
      </main>
    </>
  )
}
