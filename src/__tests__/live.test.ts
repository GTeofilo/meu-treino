import { describe, expect, it } from 'vitest'
import type { Session, SetLog, WorkoutItem } from '../db'
import { applyRestAction, buildLiveState } from '../live'

const item = (uid: string, exerciseId: string, sets = 3): WorkoutItem => ({ uid, exerciseId, sets, reps: '8-12', restSec: 90 })
const session = (over: Partial<Session> = {}): Session => ({
  workoutName: 'Treino A',
  items: [item('a', 'supino'), item('b', 'remada')],
  startedAt: 1000,
  ...over,
})
const log = (itemUid: string, setIndex: number, done: boolean, weight: number | null = 40, reps: number | null = 10): SetLog => ({
  sessionId: 1,
  exerciseId: itemUid === 'a' ? 'supino' : 'remada',
  itemUid,
  setIndex,
  weight,
  reps,
  done,
  at: 0,
})
const names: Record<string, string> = { supino: 'Supino reto', remada: 'Remada baixa' }
const nameOf = (id: string) => names[id]

describe('buildLiveState', () => {
  it('sem exercício aberto mostra a primeira série pendente', () => {
    const s = buildLiveState(session(), [log('a', 0, true)], undefined, nameOf, null)
    expect(s).toMatchObject({ exercise: 'Supino reto', uid: 'a', setIndex: 1, detail: 'Série 2 de 3 · meta 8-12', nextLabel: 'Remada baixa', restSec: 90 })
    // Carries the weight/reps registered in the set above.
    expect(s).toMatchObject({ weight: 40, reps: 10 })
  })

  it('leva a prévia do próximo exercício para o botão Próximo', () => {
    const s = buildLiveState(session(), [log('a', 0, true)], undefined, nameOf, null)
    expect(s.nextState).toMatchObject({ exercise: 'Remada baixa', uid: 'b', setIndex: 0, detail: 'Série 1 de 3 · meta 8-12' })
    expect(s.nextState?.nextLabel).toBeUndefined()
    expect(buildLiveState(session(), [], undefined, nameOf, 'b').nextState).toBeUndefined()
  })

  it('usa o exercício aberto na tela', () => {
    const s = buildLiveState(session(), [], undefined, nameOf, 'b')
    expect(s).toMatchObject({ exercise: 'Remada baixa', setIndex: 0, reps: 8 })
    expect(s.nextLabel).toBeUndefined()
    expect(s.weight).toBeUndefined()
  })

  it('usa a carga do último treino como sugestão', () => {
    const prev = new Map([['supino', [log('a', 0, true, 50, 9)]]])
    expect(buildLiveState(session(), [], prev, nameOf, null)).toMatchObject({ weight: 50, reps: 9 })
  })

  it('valores digitados na série atual têm prioridade', () => {
    const s = buildLiveState(session(), [log('a', 0, false, 42.5, 7)], undefined, nameOf, null)
    expect(s).toMatchObject({ setIndex: 0, weight: 42.5, reps: 7 })
  })

  it('exercício aberto já concluído não oferece série', () => {
    const logs = [0, 1, 2].map((i) => log('a', i, true))
    const s = buildLiveState(session(), logs, undefined, nameOf, 'a')
    expect(s).toMatchObject({ setIndex: -1, detail: 'Exercício concluído · 3 séries', nextLabel: 'Remada baixa' })
  })

  it('treino todo feito', () => {
    const logs = [...[0, 1, 2].map((i) => log('a', i, true)), ...[0, 1, 2].map((i) => log('b', i, true))]
    expect(buildLiveState(session(), logs, undefined, nameOf, null)).toMatchObject({ exercise: 'Todas as séries feitas', setIndex: -1 })
  })

  it('leva o fim do descanso e o início do treino', () => {
    const s = buildLiveState(session({ restTimer: { end: 5000, total: 90 } }), [], undefined, nameOf, null)
    expect(s).toMatchObject({ restEnd: 5000, sessionStart: 1000 })
  })

  it('tela do aeróbico', () => {
    const cardio = { min: 10, max: 15, intensity: 'Moderado' as const, modality: 'Bike', weekly: '', frequency: '' }
    expect(buildLiveState(session({ cardio }), [], undefined, nameOf, 'cardio')).toMatchObject({ exercise: 'Aeróbico', detail: 'Meta: 10 a 15 min', setIndex: -1 })
  })
})

describe('applyRestAction', () => {
  const rest = { end: 100_000, total: 90 }
  it('+15s soma ao fim e ao total', () => {
    expect(applyRestAction(rest, 15, 50_000)).toEqual({ end: 115_000, total: 105 })
  })
  it('−15s tira do fim', () => {
    expect(applyRestAction(rest, -15, 50_000)).toEqual({ end: 85_000, total: 90 })
  })
  it('−15s além do fim encerra o descanso', () => {
    expect(applyRestAction(rest, -15, 90_000)).toBeNull()
  })
  it('pular encerra; sem descanso não faz nada', () => {
    expect(applyRestAction(rest, 0, 50_000)).toBeNull()
    expect(applyRestAction(undefined, 15, 50_000)).toBeNull()
    expect(applyRestAction(rest, 15, 120_000)).toBeNull()
  })
})
