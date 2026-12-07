import { Capacitor } from '@capacitor/core'
import { useEffect, useState } from 'react'
import {
  DARK_ACCENTS,
  DEFAULT_APPEARANCE,
  LIGHT_ACCENTS,
  imageToDataUrl,
  loadAppearance,
  saveAppearance,
  type Appearance,
} from '../appearance'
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

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`sem resposta em ${ms / 1000} s`)), ms))])
}

const errText = (e: unknown) => {
  const err = e as { name?: string; message?: string }
  return `${err?.name && err.name !== 'Error' ? `${err.name}: ` : ''}${err?.message ?? String(e)}`
}

const APK_URL = 'https://github.com/GTeofilo/meu-treino/releases/latest/download/meu-treino.apk'

/** Link to the Android app: download on the website, update inside the installed app. */
function AndroidApp() {
  const native = Capacitor.isNativePlatform()
  return (
    <section className="card card-col">
      <h2 className="section-title">App Android</h2>
      <p className="muted small">
        {native
          ? 'Para atualizar, baixe a versão mais recente e instale por cima desta. Seus dados são mantidos.'
          : 'Versão instalável (APK) com os dados guardados no próprio app, fora do Chrome. Os dados não passam sozinhos do site para o app: use Exportar backup aqui e Restaurar backup no app.'}
      </p>
      <a className="btn btn-ghost btn-block" href={APK_URL} target="_blank" rel="noreferrer">
        {native ? 'Baixar a versão mais recente' : 'Baixar o app Android (APK)'}
      </a>
    </section>
  )
}

/** Theme, accent colour per theme and optional background image. */
function AppearanceSettings() {
  const [a, setA] = useState<Appearance>(loadAppearance)
  const [msg, setMsg] = useState('')
  const update = (patch: Partial<Appearance>) => {
    const next = { ...a, ...patch }
    try {
      saveAppearance(next)
      setA(next)
      setMsg('')
    } catch {
      setMsg('Não foi possível salvar: a imagem é grande demais. Tente outra.')
    }
  }
  const dark = a.theme === 'dark'
  const accent = dark ? a.accentDark : a.accentLight
  const setAccent = (c: string) => update(dark ? { accentDark: c } : { accentLight: c })

  const pickImage = async (file: File | undefined) => {
    if (!file) return
    try {
      update({ image: await imageToDataUrl(file) })
    } catch {
      setMsg('Não foi possível abrir essa imagem.')
    }
  }

  return (
    <section className="card card-col">
      <h2 className="section-title">Aparência</h2>

      <span className="small muted">Tema</span>
      <div className="chips">
        <button type="button" className={`chip ${dark ? 'on' : ''}`} onClick={() => update({ theme: 'dark' })}>
          Escuro
        </button>
        <button type="button" className={`chip ${!dark ? 'on' : ''}`} onClick={() => update({ theme: 'light' })}>
          Claro
        </button>
      </div>

      <span className="small muted">Cor de destaque do tema {dark ? 'escuro (com o preto)' : 'claro (com o branco)'}</span>
      <div className="swatches">
        {(dark ? DARK_ACCENTS : LIGHT_ACCENTS).map((c) => (
          <button
            key={c}
            type="button"
            className={`swatch ${accent.toLowerCase() === c ? 'on' : ''}`}
            style={{ background: c }}
            aria-label={`Cor ${c}`}
            onClick={() => setAccent(c)}
          />
        ))}
        <label className="swatch swatch-custom" title="Outra cor" style={{ background: accent }}>
          <span aria-hidden>＋</span>
          <input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} aria-label="Escolher outra cor" />
        </label>
      </div>

      <span className="small muted">Imagem de fundo</span>
      {a.image ? (
        <div className="bg-preview" style={{ backgroundImage: `url("${a.image}")` }} />
      ) : (
        <p className="small muted">Sem imagem: fundo liso do tema.</p>
      )}
      <div className="row-actions">
        <label className="btn btn-ghost btn-sm">
          {a.image ? 'Trocar imagem' : 'Escolher imagem'}
          <input type="file" accept="image/*" hidden onChange={(e) => pickImage(e.target.files?.[0])} />
        </label>
        {a.image && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => update({ image: undefined })}>
            Remover imagem
          </button>
        )}
      </div>
      <p className="muted small">A imagem fica escurecida no tema escuro e clareada no tema claro, para o texto continuar legível.</p>
      {msg && <p className="small warn-text">{msg}</p>}
      {(a.theme !== DEFAULT_APPEARANCE.theme || accent !== (dark ? DEFAULT_APPEARANCE.accentDark : DEFAULT_APPEARANCE.accentLight) || a.image) && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => update({ ...DEFAULT_APPEARANCE, image: undefined })}>
          Voltar ao padrão
        </button>
      )}
    </section>
  )
}

/** Checks whether the on-device database reads and writes, and offers a clean restart. */
function DbDoctor() {
  const [lines, setLines] = useState<string[]>([])
  const [running, setRunning] = useState(false)
  const version = new URL(import.meta.url).pathname.split('/').pop()

  const test = async () => {
    setRunning(true)
    const out: string[] = []
    const t0 = performance.now()
    try {
      const [ex, pr, wk] = await withTimeout(Promise.all([db.exercises.count(), db.programs.count(), db.workouts.count()]), 5000)
      out.push(`✓ Leitura ok (${Math.round(performance.now() - t0)} ms): ${ex} exercícios, ${pr} programas, ${wk} treinos`)
    } catch (e) {
      out.push(`✗ Leitura falhou: ${errText(e)}`)
    }
    const t1 = performance.now()
    try {
      await withTimeout(
        db.transaction('rw', db.programs, db.workouts, async () => {
          const id = await db.programs.add({ goal: 'adaptacao', split: 'A', level: 0, label: 'teste', active: 0, createdAt: Date.now() })
          await db.programs.delete(id)
        }),
        5000,
      )
      out.push(`✓ Gravação ok (${Math.round(performance.now() - t1)} ms)`)
    } catch (e) {
      out.push(`✗ Gravação falhou: ${errText(e)}`)
    }
    setLines(out)
    setRunning(false)
  }

  const reset = async () => {
    if (
      !confirm(
        'Apagar TODOS os dados do app neste celular (treinos, programas, histórico de cargas e dias treinados) e recomeçar do zero?\n\nIsso não pode ser desfeito. Se puder, exporte um backup antes.',
      )
    )
      return
    db.close()
    const req = indexedDB.deleteDatabase('meu-treino')
    req.onsuccess = () => location.reload()
    req.onerror = () => alert(`Não foi possível apagar: ${errText(req.error)}`)
    req.onblocked = () =>
      alert('Outra janela ou aba do Meu Treino está usando os dados. Feche todas, force a parada do Chrome nas configurações do Android e tente de novo.')
  }

  return (
    <section className="card card-col">
      <h2 className="section-title">Diagnóstico</h2>
      <p className="muted small">Se o app travar ao salvar (ex.: “o banco de dados não respondeu”), teste aqui.</p>
      <button type="button" className="btn btn-ghost btn-block" disabled={running} onClick={test}>
        {running ? 'Testando…' : 'Testar banco de dados'}
      </button>
      {lines.map((l) => (
        <p key={l} className={`small ${l.startsWith('✓') ? 'ok-text' : ''}`}>
          {l}
        </p>
      ))}
      <button type="button" className="btn btn-danger-ghost btn-block" onClick={reset}>
        Apagar dados e recomeçar
      </button>
      <p className="muted small">Versão: {version}</p>
    </section>
  )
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
        <AppearanceSettings />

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

        <AndroidApp />

        <DbDoctor />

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
