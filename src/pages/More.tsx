import { useEffect, useState } from 'react'
import {
  DARK_ACCENTS,
  DEFAULT_APPEARANCE,
  LIGHT_ACCENTS,
  hexToHsl,
  hslToHex,
  inkFor,
  imageToDataUrl,
  loadAppearance,
  normalizeHex,
  saveAppearance,
  type Appearance,
} from '../appearance'
import { PageHeader } from '../components/PageHeader'
import { BACKUP_APP, BACKUP_VERSION, checkBackup, summarizeBackup, type BackupData } from '../backup'
import { db, requestPersistentStorage, type Exercise, type Program, type Session, type SetLog, type Workout } from '../db'
import { loadPlaylist, savePlaylist } from '../music'
import { isNative, musicAccess, openMusicAccess, saveTextFile } from '../native'
import { APK_URL, APP_VERSION, useAvailableUpdate } from '../update'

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
  const data: BackupData = {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    exercises,
    programs: await db.programs.toArray(),
    workouts: await db.workouts.toArray(),
    sessions: await db.sessions.toArray(),
    sets: await db.sets.toArray(),
  }
  await saveTextFile(`meu-treino-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data), 'application/json')
}

async function readBackup(file: File): Promise<BackupData> {
  let raw: unknown
  try {
    raw = JSON.parse(await file.text())
  } catch {
    throw new Error('Arquivo não é um backup deste app.')
  }
  return checkBackup(raw)
}

async function restoreBackup(data: BackupData): Promise<string> {
  // Rebuild blobs before opening the transaction: awaiting fetch inside it would close it.
  const exercises: Exercise[] = await Promise.all(
    (data.exercises as (Exercise & { media?: string })[]).map(async (e) => ({
      ...e,
      media: typeof e.media === 'string' ? await (await fetch(e.media)).blob() : undefined,
    })),
  )
  await db.transaction('rw', [db.exercises, db.programs, db.workouts, db.sessions, db.sets], async () => {
    await Promise.all([db.exercises.clear(), db.programs.clear(), db.workouts.clear(), db.sessions.clear(), db.sets.clear()])
    await db.exercises.bulkAdd(exercises)
    await db.programs.bulkAdd(data.programs as Program[])
    await db.workouts.bulkAdd(data.workouts as Workout[])
    await db.sessions.bulkAdd(data.sessions as Session[])
    await db.sets.bulkAdd(data.sets as SetLog[])
  })
  return `Backup restaurado: ${data.workouts.length} treinos, ${data.sessions.length} sessões.`
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`sem resposta em ${ms / 1000} s`)), ms))])
}

const errText = (e: unknown) => {
  const err = e as { name?: string; message?: string }
  return `${err?.name && err.name !== 'Error' ? `${err.name}: ` : ''}${err?.message ?? String(e)}`
}

/** Link to the Android app: download on the website, update inside the installed app. */
function AndroidApp() {
  const native = isNative()
  const update = useAvailableUpdate()
  return (
    <section className="card card-col">
      <h2 className="section-title">App Android</h2>
      {native && (
        <p className="small">
          Versão instalada: <strong>{APP_VERSION}</strong>
          {update.version ? (
            <span className="ok-text"> · nova versão {update.version} disponível</span>
          ) : (
            <span className="muted"> · atualizada</span>
          )}
        </p>
      )}
      <p className="muted small">
        {native
          ? 'Para atualizar, baixe a versão mais recente e instale por cima desta. Seus dados são mantidos.'
          : 'Versão instalável (APK) com os dados guardados no próprio app, fora do Chrome. Os dados não passam sozinhos do site para o app: use Exportar backup aqui e Restaurar backup no app.'}
      </p>
      <a className={`btn btn-block ${native && update.version ? 'btn-primary' : 'btn-ghost'}`} href={APK_URL} target="_blank" rel="noreferrer">
        {native ? 'Baixar a versão mais recente' : 'Baixar o app Android (APK)'}
      </a>
    </section>
  )
}

/**
 * Palette of colours that read well on the theme, plus an own picker (hue and lightness):
 * the phone's native one (input type="color") is unreliable in the Android app.
 * With allowDefault, the first swatch means "no colour chosen" (the theme's grey).
 */
function ColorChoice({
  dark,
  value,
  onChange,
  allowDefault = false,
}: {
  dark: boolean
  value: string | undefined
  onChange: (hex: string | undefined) => void
  allowDefault?: boolean
}) {
  const [custom, setCustom] = useState<[number, number, number] | null>(null)
  /** Lightness range that keeps the colour readable on the theme background. */
  const [minL, maxL] = dark ? [45, 85] : [18, 50]
  const shown = value ?? 'var(--muted)'

  const openCustom = () => {
    if (custom) return setCustom(null)
    const [h, sat, l] = hexToHsl(value ?? (dark ? DEFAULT_APPEARANCE.accentDark : DEFAULT_APPEARANCE.accentLight))
    setCustom([h, Math.max(sat, 60), Math.min(maxL, Math.max(minL, l))])
  }
  const setPart = (i: 0 | 2, n: number) => {
    if (!custom) return
    const next: [number, number, number] = [...custom]
    next[i] = n
    setCustom(next)
    onChange(hslToHex(...next))
  }
  const pick = (c: string | undefined) => {
    setCustom(null)
    onChange(c === undefined ? undefined : (normalizeHex(c) ?? undefined))
  }

  return (
    <>
      <div className="swatches">
        {allowDefault && (
          <button
            type="button"
            className={`swatch swatch-default ${value === undefined ? 'on' : ''}`}
            style={{ background: 'var(--muted)' }}
            aria-label="Cinza (padrão)"
            title="Cinza (padrão)"
            onClick={() => pick(undefined)}
          />
        )}
        {(dark ? DARK_ACCENTS : LIGHT_ACCENTS).map((c) => (
          <button
            key={c}
            type="button"
            className={`swatch ${value?.toLowerCase() === c ? 'on' : ''}`}
            style={{ background: c }}
            aria-label={`Cor ${c}`}
            onClick={() => pick(c)}
          />
        ))}
        <button
          type="button"
          className={`swatch swatch-custom ${custom ? 'on' : ''}`}
          title="Outra cor"
          aria-label="Escolher outra cor"
          aria-expanded={!!custom}
          style={{ background: shown }}
          onClick={openCustom}
        >
          <span aria-hidden>＋</span>
        </button>
      </div>
      {custom && (
        <div className="color-picker">
          <label className="field">
            <span>Tom</span>
            <input type="range" className="hue-range" min={0} max={359} value={custom[0]} onChange={(e) => setPart(0, Number(e.target.value))} />
          </label>
          <label className="field">
            <span>Claridade</span>
            <input
              type="range"
              min={minL}
              max={maxL}
              value={custom[2]}
              style={{
                background: `linear-gradient(to right, ${hslToHex(custom[0], custom[1], minL)}, ${hslToHex(custom[0], custom[1], maxL)})`,
              }}
              onChange={(e) => setPart(2, Number(e.target.value))}
            />
          </label>
          <div className="color-preview" style={{ background: shown, color: inkFor(value ?? '#808080') }}>
            {value ?? 'padrão'}
          </div>
        </div>
      )}
    </>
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
  const secondary = dark ? a.secondaryDark : a.secondaryLight
  const setAccent = (hex: string) => update(dark ? { accentDark: hex } : { accentLight: hex })
  const setSecondary = (hex: string | undefined) => update(dark ? { secondaryDark: hex } : { secondaryLight: hex })
  const isDefault =
    a.theme === DEFAULT_APPEARANCE.theme &&
    a.accentDark === DEFAULT_APPEARANCE.accentDark &&
    a.accentLight === DEFAULT_APPEARANCE.accentLight &&
    !a.secondaryDark &&
    !a.secondaryLight &&
    !a.image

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
      <ColorChoice key={`accent-${a.theme}`} dark={dark} value={accent} onChange={(c) => c && setAccent(c)} />

      <span className="small muted">Cor secundária (barra do prazo da fase)</span>
      <ColorChoice key={`secondary-${a.theme}`} dark={dark} value={secondary} onChange={setSecondary} allowDefault />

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
      {!isDefault && (
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => update({ ...DEFAULT_APPEARANCE, secondaryDark: undefined, secondaryLight: undefined, image: undefined })}
        >
          Voltar ao padrão
        </button>
      )}
    </section>
  )
}

/** Workout playlist and, in the Android app, the song on the lock screen card. */
function MusicSettings() {
  const native = isNative()
  const [link, setLink] = useState(loadPlaylist)
  const [saved, setSaved] = useState(loadPlaylist)
  const [msg, setMsg] = useState('')
  const [access, setAccess] = useState<boolean | null>(null)

  useEffect(() => {
    if (!native) return
    const check = () => musicAccess().then(setAccess)
    check()
    // Coming back from the Android settings screen.
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [native])

  const save = () => {
    try {
      setSaved(savePlaylist(link))
      setMsg(link.trim() ? 'Playlist salva.' : 'Playlist removida.')
    } catch (e) {
      setMsg(errText(e))
    }
  }

  return (
    <section className="card card-col">
      <h2 className="section-title">Música no treino</h2>
      <label className="field">
        <span>Link da playlist do treino</span>
        <input
          className="input"
          inputMode="url"
          placeholder="https://open.spotify.com/playlist/…"
          value={link}
          onChange={(e) => setLink(e.target.value)}
        />
      </label>
      <p className="muted small">
        No Spotify: abra a playlist → ⋮ → Compartilhar → Copiar link. A tela do treino ganha o botão “Abrir minha playlist”.
      </p>
      {link.trim() !== saved && (
        <button type="button" className="btn btn-primary btn-sm" onClick={save}>
          Salvar playlist
        </button>
      )}
      {native && (
        <>
          <p className="small">
            {access
              ? '✓ O card da tela de bloqueio mostra a música que está tocando.'
              : 'O card da tela de bloqueio já tem os botões ⏮ ⏯ ⏭. Para mostrar também o nome da música, permita o acesso a notificações.'}
          </p>
          {access === false && (
            <>
              <button type="button" className="btn btn-ghost btn-block" onClick={() => openMusicAccess()}>
                Permitir mostrar a música
              </button>
              <p className="muted small">
                Na tela que abrir, ative o Meu Treino. Se a opção estiver bloqueada (“configuração restrita”), vá em Configurações →
                Apps → Meu Treino → ⋮ (canto de cima) → <b>Permitir configurações restritas</b> e tente de novo. O app só usa isso para
                ler o player de música.
              </p>
            </>
          )}
        </>
      )}
      {msg && <p className="small">{msg}</p>}
    </section>
  )
}

/** Checks whether the on-device database reads and writes, and offers a clean restart. */
function DbDoctor() {
  const [lines, setLines] = useState<string[]>([])
  const [running, setRunning] = useState(false)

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
      alert(
        isNative()
          ? 'O banco de dados ainda está em uso. Feche o Meu Treino (tire-o da lista de apps recentes), abra de novo e tente outra vez.'
          : 'Outra janela ou aba do Meu Treino está usando os dados. Feche todas, force a parada do Chrome nas configurações do Android e tente de novo.',
      )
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
      <p className="muted small">Versão: {APP_VERSION}</p>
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

  const onImport = async (input: HTMLInputElement) => {
    const file = input.files?.[0]
    input.value = '' // picking the same file again must trigger it again
    if (!file) return
    try {
      const data = await readBackup(file)
      // Show what is in the file before replacing everything.
      if (!confirm(`${summarizeBackup(data)}\n\nRestaurar? Todos os dados atuais do app serão substituídos.`)) return
      setMessage(await restoreBackup(data))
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
          <button type="button" className="btn btn-primary btn-block" onClick={async () => {
              setMessage('')
              try {
                await exportBackup()
              } catch (err) {
                // Closing the share sheet without picking a destination is not an error.
                if (!/cancel/i.test(String((err as Error)?.message ?? err))) setMessage(`Erro ao exportar: ${errText(err)}`)
              }
            }}
          >
            Exportar backup (.json)
          </button>
          <label className="btn btn-ghost btn-block">
            Restaurar backup
            <input type="file" accept="application/json,.json" hidden onChange={(e) => onImport(e.target)} />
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

        <MusicSettings />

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
