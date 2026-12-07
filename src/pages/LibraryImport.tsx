import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { GroupFilter } from '../components/GroupFilter'
import { PageHeader } from '../components/PageHeader'
import { db } from '../db'
import { MUSCLE_GROUPS, mapLibraryMuscle } from '../muscles'
import { LIBRARY_BASE, imageUrl, normalize } from '../utils'

interface LibraryExercise {
  id: string
  name: string
  equipment: string | null
  primaryMuscles: string[]
  instructions: string[]
  images: string[]
  category: string
}

const PAGE = 40

export function LibraryImport() {
  const [library, setLibrary] = useState<LibraryExercise[]>()
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<string | null>(null)
  const [limit, setLimit] = useState(PAGE)
  const ownedIds = useLiveQuery(async () => new Set(await db.exercises.toCollection().primaryKeys()), [])

  useEffect(() => {
    fetch(`${LIBRARY_BASE}dist/exercises.json`)
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status))
        return r.json()
      })
      .then(setLibrary)
      .catch(() => setError('Não foi possível carregar a base. Verifique a conexão com a internet.'))
  }, [])

  const filtered = useMemo(() => {
    const q = normalize(query)
    return (library ?? []).filter(
      (e) =>
        e.category !== 'stretching' &&
        (!group || mapLibraryMuscle(e.primaryMuscles[0]) === group) &&
        (!q || normalize(e.name).includes(q) || normalize(e.id).includes(q)),
    )
  }, [library, query, group])

  const add = (e: LibraryExercise) =>
    db.exercises.add({
      id: e.id,
      name: e.name,
      group: mapLibraryMuscle(e.primaryMuscles[0]),
      equipment: e.equipment ?? undefined,
      images: e.images,
      instructions: e.instructions.join(' '),
      source: 'library',
      createdAt: Date.now(),
    })

  return (
    <>
      <PageHeader title="Base de exercícios" back />
      <main className="page">
        <p className="muted small">
          Base aberta <em>free-exercise-db</em> (domínio público). Os nomes e instruções estão em inglês: depois de
          adicionar, você pode renomear o exercício em Editar.
        </p>
        <input
          className="input"
          type="search"
          placeholder="Buscar em inglês: row, curl, squat…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setLimit(PAGE)
          }}
        />
        <GroupFilter groups={MUSCLE_GROUPS.filter((g) => g !== 'Outros')} value={group}
          onChange={(g) => {
            setGroup(g)
            setLimit(PAGE)
          }}
        />

        {error && <p className="error">{error}</p>}
        {!library && !error && <p className="empty">Carregando base…</p>}

        <ul className="list">
          {filtered.slice(0, limit).map((e) => {
            const owned = ownedIds?.has(e.id)
            return (
              <li key={e.id} className="row">
                <img className="thumb" src={imageUrl(e.images[0])} alt="" loading="lazy" width={48} height={48} />
                <span className="row-main">
                  <span className="row-title">{e.name}</span>
                  <span className="row-sub">
                    {mapLibraryMuscle(e.primaryMuscles[0])}
                    {e.equipment ? ` · ${e.equipment}` : ''}
                  </span>
                </span>
                <button type="button" className="btn btn-sm btn-ghost" disabled={owned} onClick={() => add(e)}>
                  {owned ? 'Adicionado' : '+ Adicionar'}
                </button>
              </li>
            )
          })}
        </ul>
        {filtered.length > limit && (
          <button type="button" className="btn btn-ghost btn-block" onClick={() => setLimit((l) => l + PAGE)}>
            Mostrar mais ({filtered.length - limit})
          </button>
        )}
      </main>
    </>
  )
}
