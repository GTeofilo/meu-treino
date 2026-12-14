import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Photo } from '../components/ExerciseMedia'
import { useObjectUrl } from '../hooks'
import { PageHeader } from '../components/PageHeader'
import { db, type Exercise } from '../db'
import { MUSCLE_GROUPS } from '../muscles'
import { uid, youtubeId } from '../utils'

const MAX_MEDIA_MB = 60

export function ExerciseForm() {
  const params = useParams()
  const editingId = params.id ? decodeURIComponent(params.id) : undefined
  const navigate = useNavigate()

  const [original, setOriginal] = useState<Exercise>()
  const [name, setName] = useState('')
  const [group, setGroup] = useState<string>('Peito')
  const [instructions, setInstructions] = useState('')
  const [videoUrl, setVideoUrl] = useState('')
  const [media, setMedia] = useState<Blob | undefined>()
  const [mediaType, setMediaType] = useState<'image' | 'video' | undefined>()
  const [error, setError] = useState('')
  const previewUrl = useObjectUrl(media)

  useEffect(() => {
    if (!editingId) return
    db.exercises.get(editingId).then((e) => {
      if (!e) return navigate('/exercicios', { replace: true })
      setOriginal(e)
      setName(e.name)
      setGroup(e.group)
      setInstructions(e.instructions ?? '')
      setVideoUrl(e.videoUrl ?? '')
      setMedia(e.media)
      setMediaType(e.mediaType)
    })
  }, [editingId, navigate])

  const onFile = (file: File | undefined) => {
    if (!file) return
    if (file.size > MAX_MEDIA_MB * 1024 * 1024) {
      setError(`Arquivo muito grande (máx. ${MAX_MEDIA_MB} MB). Prefira um vídeo curto ou um link do YouTube.`)
      return
    }
    setError('')
    setMedia(file)
    setMediaType(file.type.startsWith('video') ? 'video' : 'image')
  }

  const save = async () => {
    if (!name.trim()) {
      setError('Dê um nome ao exercício.')
      return
    }
    const url = videoUrl.trim()
    if (url && !/^https?:\/\//.test(url)) {
      setError('O link do vídeo deve começar com http:// ou https://')
      return
    }
    const data = {
      name: name.trim(),
      group,
      instructions: instructions.trim() || undefined,
      videoUrl: url || undefined,
      media,
      mediaType: media ? mediaType : undefined,
    }
    if (original) {
      await db.exercises.update(original.id, data)
      navigate(-1)
    } else {
      const id = `custom-${uid()}`
      await db.exercises.add({ id, images: [], source: 'custom', createdAt: Date.now(), ...data })
      navigate(`/exercicios/${encodeURIComponent(id)}`, { replace: true })
    }
  }

  const remove = async () => {
    if (!original) return
    const workouts = await db.workouts.toArray()
    const used = workouts.filter((w) => w.items.some((i) => i.exerciseId === original.id))
    const msg = used.length
      ? `Este exercício está em ${used.length} treino(s) (${used.map((w) => w.name).join(', ')}) e será removido deles. O histórico de cargas é apagado. Continuar?`
      : 'Excluir este exercício e seu histórico de cargas?'
    if (!confirm(msg)) return
    await db.transaction('rw', db.exercises, db.workouts, db.sets, async () => {
      for (const w of used) {
        await db.workouts.update(w.id!, { items: w.items.filter((i) => i.exerciseId !== original.id) })
      }
      await db.sets.where('exerciseId').equals(original.id).delete()
      await db.exercises.delete(original.id)
    })
    navigate('/exercicios', { replace: true })
  }

  const yt = youtubeId(videoUrl)

  return (
    <>
      <PageHeader
        title={original ? 'Editar exercício' : 'Novo exercício'}
        back
        actions={
          <button type="button" className="btn btn-primary btn-sm" onClick={save}>
            Salvar
          </button>
        }
      />
      <main className="page">
        {error && <p className="error">{error}</p>}
        <label className="field">
          <span>Nome</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Remada máquina articulada" />
        </label>
        <label className="field">
          <span>Grupo muscular</span>
          <select className="input" value={group} onChange={(e) => setGroup(e.target.value)}>
            {MUSCLE_GROUPS.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Como executar</span>
          <textarea className="input" rows={4} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
        </label>

        <label className="field">
          <span>Link de vídeo (YouTube ou arquivo .mp4)</span>
          <input
            className="input"
            type="url"
            inputMode="url"
            value={videoUrl}
            onChange={(e) => setVideoUrl(e.target.value)}
            placeholder="https://youtube.com/shorts/…"
          />
        </label>
        {yt && <img className="media-img" src={`https://i.ytimg.com/vi/${yt}/hqdefault.jpg`} alt="Prévia do vídeo" />}

        <div className="field">
          <span>Foto ou vídeo próprio (fica salvo só no celular)</span>
          {previewUrl && mediaType === 'video' && <video className="video" src={previewUrl} controls playsInline muted />}
          {previewUrl && mediaType === 'image' && <img className="media-img" src={previewUrl} alt="Prévia" />}
          {!previewUrl && original?.images[0] && (
            <Photo className="media-img dim" path={original.images[0]} alt="Imagem atual da base" />
          )}
          <div className="row-actions">
            <label className="btn btn-ghost">
              {media ? 'Trocar arquivo' : 'Escolher / gravar'}
              <input type="file" accept="image/*,video/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
            </label>
            {media && (
              <button type="button" className="btn btn-danger-ghost" onClick={() => setMedia(undefined)}>
                Remover
              </button>
            )}
          </div>
        </div>

        {original && (
          <button type="button" className="btn btn-danger-ghost btn-block" onClick={remove}>
            Excluir exercício
          </button>
        )}
      </main>
    </>
  )
}
