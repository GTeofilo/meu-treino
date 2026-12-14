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

/* ---------------- rest timer notification ---------------- */

const REST_ID = 1
let permission: Promise<boolean> | null = null

function canNotify(): Promise<boolean> {
  permission ??= (async () => {
    try {
      let { display } = await LocalNotifications.checkPermissions()
      if (display === 'prompt' || display === 'prompt-with-rationale') display = (await LocalNotifications.requestPermissions()).display
      return display === 'granted'
    } catch {
      return false
    }
  })()
  return permission
}

/**
 * Notifies when the rest ends, so the alert also arrives with the screen locked or the app
 * in the background (where the in-page beep can't play). Replaces any previous one.
 */
export async function scheduleRestEnd(at: number): Promise<void> {
  if (!isNative() || at <= Date.now() || !(await canNotify())) return
  try {
    await LocalNotifications.cancel({ notifications: [{ id: REST_ID }] })
    await LocalNotifications.schedule({
      notifications: [{ id: REST_ID, title: 'Descanso acabou', body: 'Bora para a próxima série!', schedule: { at: new Date(at), allowWhileIdle: true } }],
    })
  } catch {
    /* notifications are a bonus: the in-app timer still works */
  }
}

/* ---------------- workout on the lock screen ---------------- */

interface WorkoutLivePlugin {
  update(state: LiveState): Promise<void>
  setBackground(opts: { image?: string }): Promise<void>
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

export async function cancelRestEnd(): Promise<void> {
  if (!isNative()) return
  try {
    await LocalNotifications.cancel({ notifications: [{ id: REST_ID }] })
  } catch {
    /* ignore */
  }
}
