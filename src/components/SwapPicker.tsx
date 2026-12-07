import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { db } from '../db'
import { normalize } from '../utils'
import { ExerciseThumb } from './ExerciseMedia'

/**
 * Replace one exercise with another that works the same muscle group,
 * e.g. when the gym doesn't have the machine. Sets, reps and rest stay as they are.
 */
export function SwapPicker({
  currentId,
  onClose,
  onPick,
  permanentOption,
}: {
  currentId: string
  onClose: () => void
  onPick: (exerciseId: string, permanent: boolean) => void
  /** Show the "save in the workout too" toggle (used during a session). */
  permanentOption?: boolean
}) {
  const exercises = useLiveQuery(() => db.exercises.orderBy('name').toArray(), [])
  const current = exercises?.find((e) => e.id === currentId)
  const [query, setQuery] = useState('')
  const [allGroups, setAllGroups] = useState(false)
  const [permanent, setPermanent] = useState(true)

  const list = useMemo(() => {
    const q = normalize(query)
    return (exercises ?? []).filter(
      (e) =>
        e.id !== currentId &&
        (allGroups || !current || e.group === current.group) &&
        (!q || normalize(e.name).includes(q)),
    )
  }, [exercises, query, allGroups, current, currentId])

  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label="Trocar exercício">
      <header className="page-header">
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
          ✕
        </button>
        <h1>Trocar exercício</h1>
      </header>
      <div className="sheet-tools">
        {current && (
          <div className="swap-current">
            <ExerciseThumb exercise={current} size={40} />
            <span className="small">
              Substituir <strong>{current.name}</strong> por outro exercício de <strong>{current.group}</strong>. Séries,
              repetições e descanso continuam iguais.
            </span>
          </div>
        )}
        <input
          className="input"
          type="search"
          placeholder="Buscar exercício…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="chips">
          <button type="button" className={`chip ${!allGroups ? 'on' : ''}`} onClick={() => setAllGroups(false)}>
            Mesmo músculo ({current?.group ?? '…'})
          </button>
          <button type="button" className={`chip ${allGroups ? 'on' : ''}`} onClick={() => setAllGroups(true)}>
            Todos os grupos
          </button>
        </div>
        {permanentOption && (
          <label className="toggle">
            <input type="checkbox" checked={permanent} onChange={(e) => setPermanent(e.target.checked)} />
            <span>Salvar a troca no treino (para as próximas vezes)</span>
          </label>
        )}
      </div>
      <ul className="list sheet-list">
        {list.map((e) => (
          <li key={e.id}>
            <button type="button" className="row" onClick={() => onPick(e.id, permanent)}>
              <ExerciseThumb exercise={e} />
              <span className="row-main">
                <span className="row-title">{e.name}</span>
                <span className="row-sub">
                  {e.group}
                  {e.equipment ? ` · ${e.equipment}` : ''}
                </span>
              </span>
              <span className="chev">⇄</span>
            </button>
          </li>
        ))}
        {exercises && list.length === 0 && (
          <li className="empty">
            Nenhum exercício encontrado.{' '}
            <Link to="/exercicios/importar" className="ok-text">
              Buscar na base completa
            </Link>
          </li>
        )}
      </ul>
      <div className="sheet-footer">
        <Link className="btn btn-ghost btn-block" to="/exercicios/importar">
          Não achou? Adicionar mais exercícios da base
        </Link>
      </div>
    </div>
  )
}
