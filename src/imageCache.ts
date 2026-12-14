/**
 * Offline exercise photos in the Android app. The website caches them in its service worker;
 * the APK has none (it could serve an old version after an update), so photos are stored here
 * with the Cache API and shown from it, also without internet at the gym.
 */
import { useEffect, useState } from 'react'
import { db } from './db'
import { isNative } from './native'
import { LIBRARY_BASE, imageUrl } from './utils'

const CACHE = 'exercise-photos-v1'

const cacheable = (url: string) => url.startsWith(LIBRARY_BASE)
const hasCacheApi = () => typeof caches !== 'undefined'

/** Stored copy of the photo, downloading and storing it first when online. */
async function cachedBlob(url: string): Promise<Blob | null> {
  const cache = await caches.open(CACHE)
  const hit = await cache.match(url)
  if (hit) return hit.blob()
  const res = await fetch(url, { mode: 'cors' })
  if (!res.ok) return null
  await cache.put(url, res.clone())
  return res.blob()
}

/**
 * `src` for an exercise photo path or URL. On the website it is the plain URL; in the app it is
 * a local copy (blob: URL), falling back to the URL when the copy can't be made.
 */
export function usePhotoSrc(path: string | undefined): string | undefined {
  const url = path ? imageUrl(path) : undefined
  const local = !!url && isNative() && hasCacheApi() && cacheable(url)
  const [blobSrc, setBlobSrc] = useState<{ url: string; src: string }>()

  useEffect(() => {
    if (!local || !url) return
    let objectUrl: string | undefined
    let cancelled = false
    cachedBlob(url)
      .then((blob) => {
        if (cancelled) return
        objectUrl = blob ? URL.createObjectURL(blob) : url
        setBlobSrc({ url, src: objectUrl })
      })
      .catch(() => !cancelled && setBlobSrc({ url, src: url }))
    return () => {
      cancelled = true
      if (objectUrl?.startsWith('blob:')) URL.revokeObjectURL(objectUrl)
    }
  }, [local, url])

  if (!local) return url
  return blobSrc?.url === url ? blobSrc.src : undefined
}

/**
 * Downloads the photos of every exercise in the saved workouts, so a workout started without
 * internet still shows them. Runs in the background; skips photos already stored.
 */
export async function prefetchWorkoutPhotos(): Promise<void> {
  if (!isNative() || !hasCacheApi() || !navigator.onLine) return
  const workouts = await db.workouts.toArray()
  const ids = [...new Set(workouts.flatMap((w) => w.items.map((i) => i.exerciseId)))]
  const exercises = (await db.exercises.bulkGet(ids)).filter((e) => e != null)
  const urls = exercises.flatMap((e) => e.images.map(imageUrl)).filter(cacheable)
  const cache = await caches.open(CACHE)
  const missing: string[] = []
  for (const u of urls) if (!(await cache.match(u))) missing.push(u)
  // A few at a time: gentle on the phone's connection.
  for (let i = 0; i < missing.length; i += 4) {
    await Promise.all(missing.slice(i, i + 4).map((u) => cachedBlob(u).catch(() => null)))
  }
}
