/**
 * Native (Capacitor APK) integrations. On the website every function falls back to the
 * browser behaviour or does nothing.
 */
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { LocalNotifications } from '@capacitor/local-notifications'
import { Share } from '@capacitor/share'
import { loadAppearance } from './appearance'
import type { LiveAction, LiveState } from './live'

export const isNative = () => Capacitor.isNativePlatform()

/**
 * Saves a text file for the user. The browser downloads it; the Android WebView ignores
 * `<a download>`, so the app writes it to its cache and opens the share sheet
 * (Drive, WhatsApp, "Salvar em Arquivos"…).
 */
export async function saveTextFile(name: string, text: string, mime: string): Promise<void> {
  if (!isNative()) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([text], { type: mime }))
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
    return
  }
  const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 })
  await Share.share({ title: name, files: [uri], dialogTitle: 'Salvar backup' })
}

/* ---------------- notification permission ---------------- */

let permission: Promise<boolean> | null = null

/** Asks once for permission to show notifications (needed for the workout card on Android 13+). */
function canNotify(): Promise<boolean> {
  permission ??= (async () => {
    try {
      // Versions up to 1.0.8 scheduled a separate "rest is over" notification: drop any left over.
      LocalNotifications.cancel({ notifications: [{ id: 1 }] }).catch(() => {})
      let { display } = await LocalNotifications.checkPermissions()
      if (display === 'prompt' || display === 'prompt-with-rationale') display = (await LocalNotifications.requestPermissions()).display
      return display === 'granted'
    } catch {
      return false
    }
  })()
  return permission
}

/* ---------------- workout on the lock screen ---------------- */

interface WorkoutLivePlugin {
  update(state: LiveState): Promise<void>
  setBackground(opts: { image?: string }): Promise<void>
  musicAccess(): Promise<{ granted: boolean }>
  openMusicAccess(): Promise<void>
  stop(): Promise<void>
  addListener(event: 'action', cb: (a: LiveAction) => void): Promise<PluginListenerHandle>
}

const WorkoutLive = registerPlugin<WorkoutLivePlugin>('WorkoutLive')
let lastLive = ''
/** Background image last sent to the notification (undefined = not sent yet). */
let lastBg: string | null | undefined

/** Uses the app's background image (Aparência) on the notification card too. */
async function syncBackground() {
  const image = loadAppearance().image ?? null
  if (image === lastBg) return
  try {
    await WorkoutLive.setBackground({ image: image ?? undefined })
    lastBg = image
  } catch {
    /* plain card */
  }
}

/** Shows/updates the ongoing workout notification (APK only). Skips identical updates. */
export async function liveUpdate(state: LiveState): Promise<void> {
  const json = JSON.stringify(state)
  if (!isNative() || json === lastLive || !(await canNotify())) return
  lastLive = json
  try {
    await syncBackground()
    await WorkoutLive.update(state)
  } catch {
    lastLive = '' // e.g. app went to the background before the first start: retry on the next change
  }
}

export async function liveStop(): Promise<void> {
  if (!isNative()) return
  lastLive = ''
  lastBg = undefined
  try {
    await WorkoutLive.stop()
  } catch {
    /* ignore */
  }
}

/** Notification button taps. Returns the unsubscribe function. */
export function onLiveAction(cb: (a: LiveAction) => void): () => void {
  if (!isNative()) return () => {}
  const handle = WorkoutLive.addListener('action', cb)
  return () => {
    handle.then((h) => h.remove())
  }
}

/** Whether the workout card can show the song playing ("Acesso a notificações"). */
export async function musicAccess(): Promise<boolean> {
  if (!isNative()) return false
  try {
    return (await WorkoutLive.musicAccess()).granted
  } catch {
    return false
  }
}

/** Opens the Android screen to allow notification access. */
export async function openMusicAccess(): Promise<void> {
  if (isNative()) await WorkoutLive.openMusicAccess().catch(() => {})
}
