import { describe, expect, it } from 'vitest'
import type { SetLog } from '../db'
import { setDefaults } from '../sets'

const log = (setIndex: number, weight: number | null, reps: number | null): SetLog => ({
  sessionId: 1,
  exerciseId: 'x',
  itemUid: 'u',
  setIndex,
  weight,
  reps,
  done: true,
  at: 0,
})
const none = () => undefined

describe('setDefaults', () => {
  it('sem histórico: carga vazia e repetições do alvo (primeiro número da faixa)', () => {
    expect(setDefaults({ reps: '8-12' }, 0, undefined, none)).toEqual({ weight: null, reps: 8 })
    expect(setDefaults({ reps: '30s' }, 0, undefined, none)).toEqual({ weight: null, reps: 30 })
  })

  it('usa a mesma série do último treino', () => {
    const prev = [log(0, 40, 10), log(1, 42.5, 8)]
    expect(setDefaults({ reps: '10' }, 1, prev, none)).toEqual({ weight: 42.5, reps: 8 })
  })

  it('série a mais que o último treino: repete a anterior', () => {
    const prev = [log(0, 40, 10)]
    expect(setDefaults({ reps: '10' }, 2, prev, none)).toEqual({ weight: 40, reps: 10 })
  })

  it('carga registrada na série de cima vale para a de baixo', () => {
    const prev = [log(0, 40, 10), log(1, 40, 10), log(2, 40, 10)]
    const current = new Map([[0, { weight: 50, reps: 6 }]])
    expect(setDefaults({ reps: '10' }, 1, prev, (i) => current.get(i))).toEqual({ weight: 50, reps: 6 })
    // Two sets below still follow the last workout until the set in between is registered.
    expect(setDefaults({ reps: '10' }, 2, prev, (i) => current.get(i))).toEqual({ weight: 40, reps: 10 })
    current.set(1, { weight: 50, reps: 6 })
    expect(setDefaults({ reps: '10' }, 2, prev, (i) => current.get(i))).toEqual({ weight: 50, reps: 6 })
  })

  it('só repetições digitadas em cima: mantém a carga do último treino', () => {
    const prev = [log(0, 40, 10), log(1, 45, 8)]
    const current = new Map([[0, { weight: null, reps: 12 }]])
    expect(setDefaults({ reps: '10' }, 1, prev, (i) => current.get(i))).toEqual({ weight: 45, reps: 8 })
  })
})
