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
  /** Second colour (phase deadline bar); undefined = the theme's grey. */
  secondaryDark?: string
  secondaryLight?: string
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
    const a: Appearance = raw ? { ...DEFAULT_APPEARANCE, ...JSON.parse(raw) } : DEFAULT_APPEARANCE
    // An invalid colour (e.g. saved from a phone colour picker that returned "") made the accent
    // transparent: fall back to the default.
    return {
      ...a,
      theme: a.theme === 'light' ? 'light' : 'dark',
      accentDark: normalizeHex(a.accentDark) ?? DEFAULT_APPEARANCE.accentDark,
      accentLight: normalizeHex(a.accentLight) ?? DEFAULT_APPEARANCE.accentLight,
      secondaryDark: normalizeHex(a.secondaryDark) ?? undefined,
      secondaryLight: normalizeHex(a.secondaryLight) ?? undefined,
    }
  } catch {
    return DEFAULT_APPEARANCE
  }
}

/**
 * Returns the colour as lowercase #rrggbb, or null if it isn't a usable colour.
 * Accepts #rgb, #rrggbb and #rrggbbaa (alpha dropped: the accent must be opaque).
 */
export function normalizeHex(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const v = value.trim().toLowerCase()
  const short = v.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/)
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`
  const long = v.match(/^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/)
  return long ? `#${long[1]}` : null
}

/** h 0–360, s and l 0–100 → #rrggbb. */
export function hslToHex(h: number, s: number, l: number): string {
  const sat = s / 100
  const light = l / 100
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    const c = light - sat * Math.min(light, 1 - light) * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    return Math.round(c * 255)
      .toString(16)
      .padStart(2, '0')
  }
  return `#${f(0)}${f(8)}${f(4)}`
}

/** #rrggbb → [h 0–360, s 0–100, l 0–100]. */
export function hexToHsl(hex: string): [number, number, number] {
  const n = parseInt((normalizeHex(hex) ?? '#000000').slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return [0, 0, Math.round(l * 100)]
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [Math.round((h * 60 + 360) % 360), Math.round(s * 100), Math.round(l * 100)]
}

/** Saves and applies. Throws if the browser refuses to store it (e.g. image too big). */
export function saveAppearance(a: Appearance) {
  localStorage.setItem(KEY, JSON.stringify(a))
  applyAppearance(a)
}

/** Text colour that stays readable on top of the accent (buttons, badges). */
export function inkFor(hex: string) {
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
  const secondary = a.theme === 'dark' ? a.secondaryDark : a.secondaryLight
  if (secondary) root.style.setProperty('--accent-2', secondary)
  else root.style.removeProperty('--accent-2')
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
