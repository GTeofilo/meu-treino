/** App version and the "new version available" check for the Android app. */
import { useEffect, useState } from 'react'
import { isNative } from './native'

/** Set by CI: "1.0.9" in the APK, "site 2026-12-14 · abc1234" on the website, "dev" locally. */
export const APP_VERSION: string = import.meta.env.VITE_APP_VERSION || 'dev'

export const APK_URL = 'https://github.com/GTeofilo/meu-treino/releases/latest/download/meu-treino.apk'
const LATEST_API = 'https://api.github.com/repos/GTeofilo/meu-treino/releases/latest'
const CACHE_KEY = 'meu-treino:ultima-versao'
const DISMISS_KEY = 'meu-treino:aviso-versao-dispensado'
/** GitHub allows 60 unauthenticated requests per hour: checking every 6 h is plenty. */
const MAX_AGE = 6 * 3600 * 1000

/** "v1.0.9" / "1.0.9" → [1, 0, 9]; null when it isn't a version number. */
export function parseVersion(v: string): number[] | null {
  const m = v.trim().match(/^v?(\d+(?:\.\d+)*)$/)
  return m ? m[1].split('.').map(Number) : null
}

/** true when `latest` is a newer version than `current`. */
export function isNewer(latest: string, current: string): boolean {
  const a = parseVersion(latest)
  const b = parseVersion(current)
  if (!a || !b) return false
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0)
    if (d !== 0) return d > 0
  }
  return false
}

async function latestVersion(): Promise<string | null> {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as { at: number; tag: string } | null
    if (cached && Date.now() - cached.at < MAX_AGE) return cached.tag
  } catch {
    /* refetch */
  }
  try {
    const res = await fetch(LATEST_API, { headers: { Accept: 'application/vnd.github+json' } })
    if (!res.ok) return null
    const tag = String((await res.json()).tag_name ?? '')
    localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), tag }))
    return tag
  } catch {
    return null // offline: try again next time
  }
}

/** Newer APK version available ("1.0.9"), or null. Android app only. */
export function useAvailableUpdate(): { version: string | null; dismiss: () => void; dismissed: boolean } {
  const [version, setVersion] = useState<string | null>(null)
  const [dismissedTag, setDismissedTag] = useState(() => localStorage.getItem(DISMISS_KEY))
  useEffect(() => {
    if (!isNative()) return
    let cancelled = false
    latestVersion().then((tag) => {
      if (!cancelled && tag && isNewer(tag, APP_VERSION)) setVersion(tag.replace(/^v/, ''))
    })
    return () => {
      cancelled = true
    }
  }, [])
  return {
    version,
    dismissed: version != null && dismissedTag === version,
    dismiss: () => {
      if (!version) return
      localStorage.setItem(DISMISS_KEY, version)
      setDismissedTag(version)
    },
  }
}
