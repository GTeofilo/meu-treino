/**
 * Appearance: light/dark theme, an accent colour per theme and an optional background
 * image. Kept in localStorage (small and synchronous, so it applies before the first paint);
 * the image is shrunk to a JPEG first so it fits there.
 */

export type Theme = 'dark' | 'light'

export interface Appearance {
  theme: Theme
  accentDark: string
  accentLight: string
  /** Data URL of the background image, if any. */
  image?: string
}

const KEY = 'meu-treino:aparencia'

export const DEFAULT_APPEARANCE: Appearance = { theme: 'dark', accentDark: '#c6f432', accentLight: '#4d7c0f' }

/** Bright colours that read well on black. */
export const DARK_ACCENTS = ['#c6f432', '#34d399', '#3dd6f5', '#60a5fa', '#a78bfa', '#ff5fa2', '#ff8a3d', '#facc15']
/** Deeper colours that read well on white. */
export const LIGHT_ACCENTS = ['#4d7c0f', '#047857', '#0e7490', '#2563eb', '#6d28d9', '#be185d', '#c2410c', '#a16207']

export function loadAppearance(): Appearance {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? { ...DEFAULT_APPEARANCE, ...JSON.parse(raw) } : DEFAULT_APPEARANCE
  } catch {
    return DEFAULT_APPEARANCE
  }
}

/** Saves and applies. Throws if the browser refuses to store it (e.g. image too big). */
export function saveAppearance(a: Appearance) {
  localStorage.setItem(KEY, JSON.stringify(a))
  applyAppearance(a)
}

/** Text colour that stays readable on top of the accent (buttons, badges). */
function inkFor(hex: string) {
  const n = parseInt(hex.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return luminance > 0.35 ? '#111300' : '#ffffff'
}

export function applyAppearance(a: Appearance) {
  const root = document.documentElement
  const accent = a.theme === 'dark' ? a.accentDark : a.accentLight
  root.dataset.theme = a.theme
  root.style.setProperty('--accent', accent)
  root.style.setProperty('--accent-ink', inkFor(accent))
  if (a.image) {
    root.dataset.bg = 'image'
    root.style.setProperty('--bg-image', `url("${a.image}")`)
  } else {
    delete root.dataset.bg
    root.style.removeProperty('--bg-image')
  }
  // Status bar / browser chrome colour.
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', a.theme === 'dark' ? '#0f1012' : '#f3f4f6')
}

/** Shrinks a picked photo to at most 1280 px on the long side, as JPEG (~100–300 KB). */
export async function imageToDataUrl(file: File, maxSide = 1280, quality = 0.78): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', quality)
}
