import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ExerciseThumb } from '../components/ExerciseMedia'
import { GroupFilter } from '../components/GroupFilter'
import { PageHeader } from '../components/PageHeader'
import { db } from '../db'
import { MUSCLE_GROUPS } from '../muscles'
import { normalize } from '../utils'

export function Exercises() {
  const exercises = useLiveQuery(() => db.exercises.orderBy('name').toArray(), [])
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<string | null>(null)

  const sections = useMemo(() => {
    const q = normalize(query)
    const filtered = (exercises ?? []).filter(
      (e) => (!group || e.group === group) && (!q || normalize(e.name).includes(q)),
    )
    const order = new Map<string, number>(MUSCLE_GROUPS.map((g, i) => [g, i]))
    const groups = new Map<string, typeof filtered>()
    for (const e of filtered) groups.set(e.group, [...(groups.get(e.group) ?? []), e])
    return [...groups.entries()].sort((a, b) => (order.get(a[0]) ?? 99) - (order.get(b[0]) ?? 99))
  }, [exercises, query, group])

  return (
    <>
      <PageHeader
        title="Exercícios"
        actions={
          <Link className="btn btn-primary btn-sm" to="/exercicios/novo">
            + Novo
          </Link>
        }
      />
      <main className="page">
        <input
          className="input"
          type="search"
          placeholder="Buscar exercício…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <GroupFilter groups={MUSCLE_GROUPS} value={group} onChange={setGroup} />

        {sections.map(([g, list]) => (
          <section key={g}>
            <h2 className="section-title">{g}</h2>
            <ul className="list">
              {list.map((e) => (
                <li key={e.id}>
                  <Link className="row" to={`/exercicios/${encodeURIComponent(e.id)}`}>
                    <ExerciseThumb exercise={e} />
                    <span className="row-main">
                      <span className="row-title">{e.name}</span>
                      {(e.videoUrl || e.media) && <span className="row-sub">com vídeo/mídia própria</span>}
                    </span>
                    <span className="chev">›</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {exercises && sections.length === 0 && <p className="empty">Nenhum exercício encontrado.</p>}

        <Link className="btn btn-ghost btn-block" to="/exercicios/importar">
          Buscar mais na base aberta (800+ exercícios)
        </Link>
      </main>
    </>
  )
}
