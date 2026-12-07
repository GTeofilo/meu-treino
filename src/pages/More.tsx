import { useEffect, useState } from 'react'
import { PageHeader } from '../components/PageHeader'
import { db, requestPersistentStorage, type Exercise } from '../db'

const BACKUP_APP = 'meu-treino'

const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as string)
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })

async function exportBackup() {
  const exercises = await Promise.all(
    (await db.exercises.toArray()).map(async (e) => ({ ...e, media: e.media ? await blobToDataUrl(e.media) : undefined })),
  )
  const data = {
    app: BACKUP_APP,
    version: 1,
    exportedAt: new Date().toISOString(),
    exercises,
    programs: await db.programs.toArray(),
    workouts: await db.workouts.toArray(),
    sessions: await db.sessions.toArray(),
    sets: await db.sets.toArray(),
  }
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `meu-treino-backup-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}

async function importBackup(file: File): Promise<string> {
  const data = JSON.parse(await file.text())
  if (data?.app !== BACKUP_APP || !Array.isArray(data.exercises)) throw new Error('Arquivo não é um backup deste app.')
  // Rebuild blobs before opening the transaction: awaiting fetch inside it would close it.
  const exercises: Exercise[] = await Promise.all(
    data.exercises.map(async (e: Exercise & { media?: string }) => ({
      ...e,
      media: typeof e.media === 'string' ? await (await fetch(e.media)).blob() : undefined,
    })),
  )
  await db.transaction('rw', [db.exercises, db.programs, db.workouts, db.sessions, db.sets], async () => {
    await Promise.all([db.exercises.clear(), db.programs.clear(), db.workouts.clear(), db.sessions.clear(), db.sets.clear()])
    await db.exercises.bulkAdd(exercises)
    await db.programs.bulkAdd(data.programs ?? [])
    await db.workouts.bulkAdd(data.workouts ?? [])
    await db.sessions.bulkAdd(data.sessions ?? [])
    await db.sets.bulkAdd(data.sets ?? [])
  })
  return `Backup restaurado: ${data.workouts?.length ?? 0} treinos, ${data.sessions?.length ?? 0} sessões.`
}

export function More() {
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [usage, setUsage] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted)
    navigator.storage?.estimate?.().then((e) => {
      if (e.usage != null) setUsage(`${(e.usage / 1024 / 1024).toFixed(1)} MB usados`)
    })
  }, [])

  const onImport = async (file: File | undefined) => {
    if (!file) return
    if (!confirm('Restaurar este backup? Todos os dados atuais do app serão substituídos.')) return
    try {
      setMessage(await importBackup(file))
    } catch (err) {
      setMessage(`Erro ao importar: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  return (
    <>
      <PageHeader title="Mais" />
      <main className="page">
        <section className="card card-col">
          <h2 className="section-title">Backup</h2>
          <p className="muted small">
            Seus dados ficam só neste celular. Exporte um backup de vez em quando (e antes de trocar de aparelho ou limpar
            os dados do navegador).
          </p>
          <button type="button" className="btn btn-primary btn-block" onClick={() => exportBackup()}>
            Exportar backup (.json)
          </button>
          <label className="btn btn-ghost btn-block">
            Restaurar backup
            <input type="file" accept="application/json,.json" hidden onChange={(e) => onImport(e.target.files?.[0])} />
          </label>
          {message && <p className="small">{message}</p>}
        </section>

        <section className="card card-col">
          <h2 className="section-title">Armazenamento</h2>
          <p className="small">
            {persisted === true && '✓ Armazenamento persistente ativo: o navegador não apaga seus dados sozinho.'}
            {persisted === false && 'O navegador pode apagar os dados se faltar espaço.'}
            {persisted === null && 'Verificando…'}
            {usage && ` (${usage})`}
          </p>
          {persisted === false && (
            <button type="button" className="btn btn-ghost btn-block" onClick={async () => setPersisted(await requestPersistentStorage())}>
              Ativar armazenamento persistente
            </button>
          )}
        </section>

        <section className="card card-col">
          <h2 className="section-title">Sobre</h2>
          <p className="muted small">
            Fotos e base de exercícios:{' '}
            <a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noreferrer">
              free-exercise-db
            </a>{' '}
            (domínio público). Os vídeos vêm dos links ou arquivos que você adicionar.
          </p>
        </section>
      </main>
    </>
  )
}
