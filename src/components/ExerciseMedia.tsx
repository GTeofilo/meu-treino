import { useEffect, useState } from 'react'
import type { Exercise } from '../db'
import { useObjectUrl } from '../hooks'
import { usePhotoSrc } from '../imageCache'
import { youtubeId } from '../utils'

/** Exercise photo from the library: stored on the phone in the app, so it also works offline. */
export function Photo({ path, ...props }: { path: string } & Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'>) {
  const src = usePhotoSrc(path)
  return src ? <img src={src} {...props} /> : <span className={props.className} style={props.style} aria-hidden />
}

export function ExerciseThumb({ exercise, size = 48 }: { exercise?: Exercise; size?: number }) {
  const mediaUrl = useObjectUrl(exercise?.mediaType === 'image' ? exercise.media : undefined)
  const style = { width: size, height: size }
  if (!mediaUrl && exercise?.images[0]) return <Photo className="thumb" style={style} path={exercise.images[0]} alt="" loading="lazy" />
  if (!mediaUrl) {
    return (
      <div className="thumb thumb-empty" style={style} aria-hidden>
        {exercise?.name.charAt(0).toUpperCase() ?? '?'}
      </div>
    )
  }
  return <img className="thumb" style={style} src={mediaUrl} alt="" loading="lazy" />
}

/** Start/end photos shown in a loop, which reads like a slow GIF of the movement. */
function FrameAnimation({ images, alt }: { images: string[]; alt: string }) {
  const [frame, setFrame] = useState(0)
  const [playing, setPlaying] = useState(true)
  useEffect(() => {
    if (!playing || images.length < 2) return
    const t = setInterval(() => setFrame((f) => (f + 1) % images.length), 1000)
    return () => clearInterval(t)
  }, [playing, images.length])

  return (
    <button
      type="button"
      className="frames"
      onClick={() => setPlaying((p) => !p)}
      aria-label={playing ? 'Pausar animação' : 'Reproduzir animação'}
    >
      {images.map((img, i) => (
        <Photo key={img} path={img} alt={i === 0 ? alt : ''} className={i === frame ? 'on' : ''} />
      ))}
      {images.length > 1 && (
        <span className="frames-badge">
          {playing ? `${frame + 1}/${images.length}` : 'pausado'}
        </span>
      )}
    </button>
  )
}

export function VideoLink({ url }: { url: string }) {
  const yt = youtubeId(url)
  if (yt) {
    return (
      <div className="video">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${yt}?rel=0`}
          title="Vídeo do exercício"
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
        />
      </div>
    )
  }
  if (/\.(mp4|webm|mov)(\?|$)/i.test(url)) {
    return <video className="video" src={url} controls loop playsInline muted />
  }
  return (
    <a className="btn btn-ghost" href={url} target="_blank" rel="noreferrer">
      Abrir vídeo ↗
    </a>
  )
}

export function ExerciseMedia({ exercise }: { exercise: Exercise }) {
  const mediaUrl = useObjectUrl(exercise.media)
  return (
    <div className="media-stack">
      {mediaUrl && exercise.mediaType === 'video' && (
        <video className="video" src={mediaUrl} controls loop playsInline muted autoPlay />
      )}
      {mediaUrl && exercise.mediaType === 'image' && (
        <img className="media-img" src={mediaUrl} alt={exercise.name} />
      )}
      {!mediaUrl && exercise.images.length > 0 && (
        <FrameAnimation images={exercise.images} alt={exercise.name} />
      )}
      {exercise.videoUrl && <VideoLink url={exercise.videoUrl} />}
      {!mediaUrl && exercise.images.length === 0 && !exercise.videoUrl && (
        <div className="media-empty">Sem imagem ou vídeo. Toque em Editar para adicionar.</div>
      )}
    </div>
  )
}
