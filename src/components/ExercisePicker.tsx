import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { db } from '../db'
import { MUSCLE_GROUPS } from '../muscles'
import { normalize } from '../utils'
import { ExerciseThumb } from './ExerciseMedia'
import { GroupFilter } from './GroupFilter'

export function ExercisePicker({
  onClose,
  onPick,
}: {
  onClose: () => void
  onPick: (exerciseIds: string[]) => void
}) {
  const exercises = useLiveQuery(() => db.exercises.orderBy('name').toArray(), [])
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<string | null>(null)
  const [selected, setSelected] = useState<string[]>([])

  const filtered = useMemo(() => {
    const q = normalize(query)
    return (exercises ?? []).filter(
      (e) => (!group || e.group === group) && (!q || normalize(e.name).includes(q)),
    )
  }, [exercises, query, group])

  const toggle = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))

  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label="Escolher exercícios">
      <header className="page-header">
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
          ✕
        </button>
        <h1>Adicionar exercícios</h1>
      </header>
      <div className="sheet-tools">
        <input
          className="input"
          type="search"
          placeholder="Buscar exercício…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <GroupFilter groups={MUSCLE_GROUPS} value={group} onChange={setGroup} />
      </div>
      <ul className="list sheet-list">
        {filtered.map((e) => {
          const pos = selected.indexOf(e.id)
          return (
            <li key={e.id}>
              <button type="button" className={`row ${pos >= 0 ? 'row-selected' : ''}`} onClick={() => toggle(e.id)}>
                <ExerciseThumb exercise={e} />
                <span className="row-main">
                  <span className="row-title">{e.name}</span>
                  <span className="row-sub">{e.group}</span>
                </span>
                <span className={`check ${pos >= 0 ? 'on' : ''}`}>{pos >= 0 ? pos + 1 : ''}</span>
              </button>
            </li>
          )
        })}
        {exercises && filtered.length === 0 && <li className="empty">Nenhum exercício encontrado.</li>}
      </ul>
      <div className="sheet-footer">
        <button
          type="button"
          className="btn btn-primary btn-block"
          disabled={selected.length === 0}
          onClick={() => onPick(selected)}
        >
          Adicionar {selected.length > 0 ? `(${selected.length})` : ''}
        </button>
      </div>
    </div>
  )
}
