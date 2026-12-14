import { useEffect, useState } from 'react'
import { NavLink, Route, Routes, useLocation, useParams } from 'react-router-dom'
import { db, ensureDbResponsive } from './db'
import { useLiveQuery } from 'dexie-react-hooks'
import { prefetchWorkoutPhotos } from './imageCache'
import { isNative, liveStop } from './native'
import { APK_URL, useAvailableUpdate } from './update'
import { ExerciseDetail } from './pages/ExerciseDetail'
import { ExerciseForm } from './pages/ExerciseForm'
import { Exercises } from './pages/Exercises'
import { History } from './pages/History'
import { LibraryImport } from './pages/LibraryImport'
import { More } from './pages/More'
import { SessionDetail } from './pages/SessionDetail'
import { SessionRun } from './pages/SessionRun'
import { GoalStep, LevelStep, SplitStep } from './pages/ProgramPicker'
import { WorkoutEdit } from './pages/WorkoutEdit'
import { WorkoutView } from './pages/WorkoutView'
import { Workouts } from './pages/Workouts'

const icon = (d: string) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
)

const TABS = [
  { to: '/', label: 'Treinos', icon: icon('M6 7v10M3 9.5v5M18 7v10M21 9.5v5M6 12h12'), end: true },
  { to: '/exercicios', label: 'Exercícios', icon: icon('M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01') },
  { to: '/historico', label: 'Histórico', icon: icon('M3 3v18h18M7 15l4-4 3 3 6-6') },
  { to: '/mais', label: 'Mais', icon: icon('M5 12h.01M12 12h.01M19 12h.01') },
]

export default function App() {
  const { pathname } = useLocation()
  const inSession = pathname.startsWith('/sessao/')

  return (
    <div className="app">
      <DbWatchdog />
      <LiveCleanup />
      <PhotoPrefetch />
      <Routes>
        <Route path="/" element={<Workouts />} />
        <Route path="/treinos/novo" element={<WorkoutEdit key="novo" />} />
        <Route path="/treinos/:id" element={<WorkoutView />} />
        <Route path="/treinos/:id/editar" element={<WorkoutEditById />} />
        <Route path="/programas" element={<GoalStep />} />
        <Route path="/programas/:goal" element={<SplitStep />} />
        <Route path="/programas/:goal/:split" element={<LevelStep />} />
        <Route path="/sessao/:id" element={<SessionRun />} />
        <Route path="/exercicios" element={<Exercises />} />
        <Route path="/exercicios/novo" element={<ExerciseForm />} />
        <Route path="/exercicios/importar" element={<LibraryImport />} />
        <Route path="/exercicios/:id" element={<ExerciseDetail />} />
        <Route path="/exercicios/:id/editar" element={<ExerciseForm />} />
        <Route path="/historico" element={<History />} />
        <Route path="/historico/:id" element={<SessionDetail />} />
        <Route path="/mais" element={<More />} />
        <Route path="*" element={<Workouts />} />
      </Routes>
      {!inSession && <UpdateBanner />}
      {!inSession && (
        <nav className="tabbar">
          {TABS.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => (isActive ? 'on' : '')}>
              {t.icon}
              {t.label}
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  )
}

/** Fresh editor state for each workout (never reuse another workout's unsaved form). */
function WorkoutEditById() {
  return <WorkoutEdit key={useParams().id} />
}

/**
 * Checks the on-device database when the app opens or comes back to the front.
 * Recovers on its own when it can; otherwise explains how to unlock it.
 */
function DbWatchdog() {
  const [stuck, setStuck] = useState(false)
  useEffect(() => {
    let running = false
    const check = async () => {
      if (running || document.visibilityState !== 'visible') return
      running = true
      const ok = await ensureDbResponsive()
      running = false
      setStuck(!ok)
      if (ok && stuck) location.reload()
    }
    check()
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [stuck])

  if (!stuck) return null
  return (
    <div className="db-stuck" role="alert">
      {isNative() ? (
        <>
          <strong>Os dados do app não estão respondendo</strong>
          <span>
            Para destravar: Configurações do Android → Apps → Meu Treino → <b>Forçar parada</b>. Depois abra o app de novo. Seus dados
            não são perdidos.
          </span>
        </>
      ) : (
        <>
          <strong>Os dados do app travaram no Chrome</strong>
          <span>
            Para destravar: Configurações do Android → Apps → Chrome → <b>Forçar parada</b>. Depois abra o Meu Treino de novo. Seus
            dados não são perdidos.
          </span>
        </>
      )}
      <button type="button" className="btn btn-sm" onClick={() => location.reload()}>
        Tentar de novo
      </button>
    </div>
  )
}

/** Removes the lock screen workout notification when no workout is in progress. */
function LiveCleanup() {
  const active = useLiveQuery(() => db.sessions.filter((s) => !s.finishedAt).count(), [])
  useEffect(() => {
    if (active === 0) liveStop()
  }, [active])
  return null
}

/**
 * Android app: stores the photos of the saved workouts on the phone (after opening, and when
 * the connection comes back), so they show at the gym without internet.
 */
function PhotoPrefetch() {
  useEffect(() => {
    const run = () => prefetchWorkoutPhotos().catch(() => {})
    const t = setTimeout(run, 3000)
    window.addEventListener('online', run)
    return () => {
      clearTimeout(t)
      window.removeEventListener('online', run)
    }
  }, [])
  return null
}

/** Android app: a newer version is published. Hidden after "Agora não" until the next version. */
function UpdateBanner() {
  const { version, dismissed, dismiss } = useAvailableUpdate()
  if (!version || dismissed) return null
  return (
    <div className="update-banner" role="status">
      <span>
        Nova versão <strong>{version}</strong> disponível. Baixe e instale por cima: seus dados são mantidos.
      </span>
      <div className="row-actions">
        <a className="btn btn-primary btn-sm" href={APK_URL} target="_blank" rel="noreferrer">
          Baixar
        </a>
        <button type="button" className="btn btn-ghost btn-sm" onClick={dismiss}>
          Agora não
        </button>
      </div>
    </div>
  )
}
