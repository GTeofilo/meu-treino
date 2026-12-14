// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../db'
import { SessionRun } from '../pages/SessionRun'

const SUPINO = 'Barbell_Bench_Press_-_Medium_Grip'
const INCLINADO = 'Barbell_Incline_Bench_Press_-_Medium_Grip'

async function newSession() {
  return (await db.sessions.add({
    workoutName: 'Treino A',
    items: [
      { uid: 'a', exerciseId: SUPINO, sets: 2, reps: '8-12', restSec: 60 },
      { uid: 'b', exerciseId: INCLINADO, sets: 1, reps: '10', restSec: 0 },
    ],
    startedAt: Date.now(),
  })) as number
}

function open(id: number, query = '') {
  return render(
    <MemoryRouter initialEntries={[`/sessao/${id}${query}`]}>
      <Routes>
        <Route path="/sessao/:id" element={<SessionRun />} />
        <Route path="/historico/:id" element={<p>tela do histórico</p>} />
        <Route path="/" element={<p>tela inicial</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(async () => {
  await db.delete()
  await db.open() // recreates the database with the exercise catalogue
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('tela do treino', () => {
  it('lista os exercícios com o progresso das séries', async () => {
    open(await newSession())
    expect(await screen.findByText('Supino reto com barra')).toBeTruthy()
    expect(screen.getByText('Supino inclinado com barra')).toBeTruthy()
    expect(screen.getByText('0/2')).toBeTruthy()
    expect(screen.getByText('0/1')).toBeTruthy()
  })

  it('registra a série com a carga digitada e inicia o descanso', async () => {
    const id = await newSession()
    open(id, '?ex=a')
    const weight = await screen.findByLabelText('Carga da série 1')
    fireEvent.change(weight, { target: { value: '42,5' } })
    fireEvent.click(screen.getAllByLabelText('Concluir série')[0])

    await waitFor(async () => {
      const sets = await db.sets.where('sessionId').equals(id).toArray()
      expect(sets).toHaveLength(1)
      expect(sets[0]).toMatchObject({ itemUid: 'a', setIndex: 0, weight: 42.5, reps: 8, done: true })
    })
    expect(await screen.findByRole('timer')).toBeTruthy()
    expect((await db.sessions.get(id))?.restTimer?.total).toBe(60)
  })

  it('sugere a carga do último treino do exercício', async () => {
    const prev = (await db.sessions.add({ workoutName: 'Antigo', items: [], startedAt: 1, finishedAt: 2 })) as number
    await db.sets.add({ sessionId: prev, exerciseId: SUPINO, itemUid: 'x', setIndex: 0, weight: 50, reps: 10, done: true, at: 2 })
    open(await newSession(), '?ex=a')
    const weight = (await screen.findByLabelText('Carga da série 1')) as HTMLInputElement
    // The last workout's sets load right after the screen.
    await waitFor(() => expect(weight.placeholder).toBe('50'))
    expect(screen.getAllByText('50 × 10').length).toBeGreaterThan(0)
  })

  it('finalizar guarda só as séries concluídas e abre o histórico', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const id = await newSession()
    await db.sets.bulkAdd([
      { sessionId: id, exerciseId: SUPINO, itemUid: 'a', setIndex: 0, weight: 40, reps: 10, done: true, at: 1 },
      { sessionId: id, exerciseId: SUPINO, itemUid: 'a', setIndex: 1, weight: 40, reps: null, done: false, at: 1 },
    ])
    open(id)
    fireEvent.click(await screen.findByRole('button', { name: 'Finalizar treino' }))
    expect(await screen.findByText('tela do histórico')).toBeTruthy()
    expect((await db.sessions.get(id))?.finishedAt).toBeTypeOf('number')
    expect(await db.sets.where('sessionId').equals(id).count()).toBe(1)
  })

  it('descartar apaga o treino e as séries', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const id = await newSession()
    await db.sets.add({ sessionId: id, exerciseId: SUPINO, itemUid: 'a', setIndex: 0, weight: 40, reps: 10, done: true, at: 1 })
    open(id)
    fireEvent.click(await screen.findByRole('button', { name: 'Descartar treino' }))
    expect(await screen.findByText('tela inicial')).toBeTruthy()
    expect(await db.sessions.get(id)).toBeUndefined()
    expect(await db.sets.count()).toBe(0)
  })
})
