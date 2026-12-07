import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ExercisePicker } from '../components/ExercisePicker'
import { ExerciseThumb } from '../components/ExerciseMedia'
import { PageHeader } from '../components/PageHeader'
import { SwapPicker } from '../components/SwapPicker'
import { db, type WorkoutItem } from '../db'
import type { CardioPlan } from '../programs'
import { uid } from '../utils'

const DEFAULT_CARDIO: CardioPlan = {
  min: 15,
  max: 20,
  intensity: 'Moderado',
  modality: 'Bike, elíptico ou esteira',
  frequency: 'Em todos os treinos',
  weekly: 'Meta de saúde (OMS): 150 min por semana de atividade moderada.',
}

export function WorkoutEdit() {
  const { id } = useParams()
  const isNew = !id
  const workoutId = isNew ? undefined : Number(id)
  const navigate = useNavigate()

  const [name, setName] = useState('')
  const [items, setItems] = useState<WorkoutItem[]>([])
  const [loaded, setLoaded] = useState(isNew)
  const [picking, setPicking] = useState(false)
  const [swapIdx, setSwapIdx] = useState<number | null>(null)
  const [cardio, setCardio] = useState<CardioPlan | undefined>()

  const exercises = useLiveQuery(() => db.exercises.toArray(), [])
  const byId = useMemo(() => new Map(exercises?.map((e) => [e.id, e])), [exercises])

  useEffect(() => {
    if (workoutId == null) return
    db.workouts.get(workoutId).then((w) => {
      if (!w) return navigate('/', { replace: true })
      setName(w.name)
      setItems(w.items)
      setCardio(w.cardio)
      setLoaded(true)
    })
  }, [workoutId, navigate])

  const update = (i: number, patch: Partial<WorkoutItem>) =>
    setItems((list) => list.map((it, j) => (j === i ? { ...it, ...patch } : it)))

  const move = (i: number, dir: -1 | 1) =>
    setItems((list) => {
      const j = i + dir
      if (j < 0 || j >= list.length) return list
      const copy = [...list]
      ;[copy[i], copy[j]] = [copy[j], copy[i]]
      return copy
    })

  const addExercises = (ids: string[]) => {
    setItems((list) => [...list, ...ids.map((exerciseId) => ({ uid: uid(), exerciseId, sets: 3, reps: '10', restSec: 90 }))])
    setPicking(false)
  }

  const save = async () => {
    const finalName = name.trim() || 'Treino sem nome'
    if (workoutId == null) {
      const last = await db.workouts.orderBy('order').last()
      await db.workouts.add({ name: finalName, items, cardio, order: (last?.order ?? 0) + 1, createdAt: Date.now() })
    } else {
      await db.workouts.update(workoutId, { name: finalName, items, cardio })
      return navigate(`/treinos/${workoutId}`, { replace: true })
    }
    navigate('/')
  }

  const remove = async () => {
    if (workoutId == null || !confirm(`Excluir o treino “${name}”? O histórico de cargas é mantido.`)) return
    await db.workouts.delete(workoutId)
    navigate('/')
  }

  if (!loaded) return null

  return (
    <>
      <PageHeader
        title={isNew ? 'Novo treino' : 'Editar treino'}
        back
        actions={
          <button type="button" className="btn btn-primary btn-sm" onClick={save}>
            Salvar
          </button>
        }
      />
      <main className="page">
        <label className="field">
          <span>Nome do treino</span>
          <input
            className="input"
            value={name}
            placeholder="Ex.: Treino A: Peito e Tríceps"
            onChange={(e) => setName(e.target.value)}
            autoFocus={isNew}
          />
        </label>

        <ul className="cards">
          {items.map((it, i) => {
            const ex = byId.get(it.exerciseId)
            return (
              <li key={it.uid} className="card card-col">
                <div className="item-head">
                  <ExerciseThumb exercise={ex} />
                  <Link className="row-main" to={`/exercicios/${encodeURIComponent(it.exerciseId)}`}>
                    <span className="row-title">{ex?.name ?? 'Exercício removido'}</span>
                    <span className="row-sub">{ex?.group}</span>
                  </Link>
                  <div className="item-tools">
                    <button type="button" className="icon-btn" aria-label="Trocar exercício" onClick={() => setSwapIdx(i)}>
                      ⇄
                    </button>
                    <button type="button" className="icon-btn" aria-label="Mover para cima" disabled={i === 0} onClick={() => move(i, -1)}>
                      ↑
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Mover para baixo"
                      disabled={i === items.length - 1}
                      onClick={() => move(i, 1)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="icon-btn danger"
                      aria-label="Remover exercício"
                      onClick={() => setItems((l) => l.filter((_, j) => j !== i))}
                    >
                      ✕
                    </button>
                  </div>
                </div>
                <div className="item-fields">
                  <label>
                    <span>Séries</span>
                    <input
                      className="input"
                      inputMode="numeric"
                      value={it.sets || ''}
                      onChange={(e) => update(i, { sets: Math.min(20, Number(e.target.value.replace(/\D/g, '')) || 0) })}
                      onBlur={() => it.sets < 1 && update(i, { sets: 1 })}
                    />
                  </label>
                  <label>
                    <span>Repetições</span>
                    <input className="input" value={it.reps} placeholder="8-12" onChange={(e) => update(i, { reps: e.target.value })} />
                  </label>
                  <label>
                    <span>Descanso (s)</span>
                    <input
                      className="input"
                      inputMode="numeric"
                      value={it.restSec || ''}
                      onChange={(e) => update(i, { restSec: Number(e.target.value.replace(/\D/g, '')) || 0 })}
                    />
                  </label>
                </div>
                <input
                  className="input input-note"
                  value={it.notes ?? ''}
                  placeholder="Observação (opcional): banco 4, pegada aberta…"
                  onChange={(e) => update(i, { notes: e.target.value || undefined })}
                />
              </li>
            )
          })}
        </ul>

        <button type="button" className="btn btn-ghost btn-block" onClick={() => setPicking(true)}>
          + Adicionar exercícios
        </button>

        <section className="card card-col cardio-edit">
          <label className="toggle">
            <input type="checkbox" checked={!!cardio} onChange={(e) => setCardio(e.target.checked ? DEFAULT_CARDIO : undefined)} />
            <span>Aeróbico ao final do treino</span>
          </label>
          {cardio && (
            <div className="item-fields">
              <label>
                <span>Mín. (min)</span>
                <input className="input" inputMode="numeric" value={cardio.min || ''} onChange={(e) => setCardio({ ...cardio, min: Number(e.target.value.replace(/D/g, '')) || 0 })} />
              </label>
              <label>
                <span>Máx. (min)</span>
                <input className="input" inputMode="numeric" value={cardio.max || ''} onChange={(e) => setCardio({ ...cardio, max: Number(e.target.value.replace(/D/g, '')) || 0 })} />
              </label>
              <label>
                <span>Intensidade</span>
                <select className="input" value={cardio.intensity} onChange={(e) => setCardio({ ...cardio, intensity: e.target.value as CardioPlan['intensity'] })}>
                  <option>Leve</option>
                  <option>Moderado</option>
                  <option>Moderado ou intervalado</option>
                </select>
              </label>
            </div>
          )}
        </section>

        {!isNew && (
          <button type="button" className="btn btn-danger-ghost btn-block" onClick={remove}>
            Excluir treino
          </button>
        )}
      </main>
      {picking && <ExercisePicker onClose={() => setPicking(false)} onPick={addExercises} />}
      {swapIdx != null && items[swapIdx] && (
        <SwapPicker
          currentId={items[swapIdx].exerciseId}
          onClose={() => setSwapIdx(null)}
          onPick={(exerciseId) => {
            update(swapIdx, { exerciseId })
            setSwapIdx(null)
          }}
        />
      )}
    </>
  )
}
