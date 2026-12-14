/** Workout playlist link (Spotify, YouTube Music, Deezer…), kept on the device. */
const KEY = 'meu-treino:playlist'

export function loadPlaylist(): string {
  return localStorage.getItem(KEY) ?? ''
}

/** Accepts only http(s) links; returns the saved value ('' clears it). */
export function savePlaylist(value: string): string {
  const v = value.trim()
  if (v && !/^https?:\/\/\S+$/i.test(v)) throw new Error('Cole o link completo da playlist (começando com https://).')
  if (v) localStorage.setItem(KEY, v)
  else localStorage.removeItem(KEY)
  return v
}
