import { describe, expect, it } from 'vitest'
import {
  GOALS,
  SPLITS,
  buildProgram,
  fitFor,
  levelsFor,
  nextStep,
  phaseEnd,
  phaseMinSessions,
  programLabel,
  templateExerciseIds,
  type Level,
} from '../programs'
import { SEED_EXERCISES } from '../seed'

const DAY = 86400000
const combos = GOALS.flatMap((g) => SPLITS.flatMap((s) => levelsFor(g.id).map((l) => [g.id, s.id, l] as const)))

describe('buildProgram', () => {
  it.each(combos)('%s %s nível %i gera treinos válidos', (goal, split, level) => {
    const workouts = buildProgram(goal, split, level)
    expect(workouts.map((w) => w.letter).join('')).toBe(split)
    for (const w of workouts) {
      expect(w.items.length).toBeGreaterThan(0)
      expect(w.cardio.min).toBeLessThanOrEqual(w.cardio.max)
      expect(w.guidance).not.toBe('')
      for (const it of w.items) {
        expect(it.sets).toBeGreaterThan(0)
        expect(it.restSec).toBeGreaterThanOrEqual(0)
        expect(it.reps).toMatch(/\d/)
      }
      // Warm-up note on exactly one exercise per workout.
      expect(w.items.filter((it) => it.notes?.startsWith('Aquecimento')).length).toBe(1)
      // Same exercise never twice in one workout.
      expect(new Set(w.items.map((it) => it.exerciseId)).size).toBe(w.items.length)
    }
    // Unique uids across the whole program (the session uses them as keys).
    const uids = workouts.flatMap((w) => w.items.map((it) => it.uid))
    expect(new Set(uids).size).toBe(uids.length)
  })

  it('corpo inteiro (A) nunca passa de 3 séries por exercício', () => {
    for (const g of GOALS) for (const l of levelsFor(g.id)) {
      for (const it of buildProgram(g.id, 'A', l)[0].items) expect(it.sets).toBeLessThanOrEqual(3)
    }
  })

  it('o nível difícil tem pelo menos tanto volume quanto o fácil', () => {
    const volume = (l: Level) => buildProgram('hipertrofia', 'ABC', l).reduce((n, w) => n + w.items.reduce((m, it) => m + it.sets, 0), 0)
    expect(volume(2)).toBeGreaterThanOrEqual(volume(0))
  })

  it('níveis antigos fora da faixa (Avançado 2) contam como Difícil', () => {
    const strip = (ws: ReturnType<typeof buildProgram>) => ws.map((w) => w.items.map(({ uid: _uid, ...rest }) => rest))
    expect(strip(buildProgram('forca', 'AB', 3 as Level))).toEqual(strip(buildProgram('forca', 'AB', 2)))
  })
})

describe('catálogo', () => {
  it('todo exercício usado pelos programas existe no catálogo inicial', () => {
    const seed = new Set(SEED_EXERCISES.map(([id]) => id))
    expect(templateExerciseIds().filter((id) => !seed.has(id))).toEqual([])
  })
})

describe('fitFor', () => {
  it('adaptação só recomenda A ou AB', () => {
    for (const l of [0, 1, 2] as Level[]) {
      expect(fitFor('adaptacao', 'A', l)).toBe('rec')
      expect(fitFor('adaptacao', 'AB', l)).toBe('rec')
      expect(fitFor('adaptacao', 'ABCDE', l)).toBe('no')
    }
  })

  it('força não recomenda ABCDE', () => {
    for (const l of [0, 1, 2] as Level[]) expect(fitFor('forca', 'ABCDE', l)).toBe('no')
  })

  it('toda combinação objetivo/nível tem ao menos uma divisão recomendada', () => {
    for (const g of GOALS) for (const l of levelsFor(g.id)) {
      expect(SPLITS.some((s) => fitFor(g.id, s.id, l) === 'rec')).toBe(true)
    }
  })
})

describe('fases', () => {
  const start = new Date(2026, 0, 5).getTime()

  it('adaptação dura 6, 4 ou 3 semanas conforme o ponto de partida', () => {
    expect((phaseEnd('adaptacao', 0, start) - start) / DAY).toBe(42)
    expect((phaseEnd('adaptacao', 1, start) - start) / DAY).toBe(28)
    expect((phaseEnd('adaptacao', 2, start) - start) / DAY).toBe(21)
  })

  it('fácil dura 6 meses, médio 18 meses e difícil 12 semanas', () => {
    expect(new Date(phaseEnd('hipertrofia', 0, start)).getMonth()).toBe(6)
    const medio = new Date(phaseEnd('hipertrofia', 1, start))
    expect([medio.getFullYear(), medio.getMonth()]).toEqual([2027, 6])
    expect((phaseEnd('hipertrofia', 2, start) - start) / DAY).toBe(84)
  })

  it('mínimo de treinos = 75% dos treinos planejados', () => {
    // 6 weeks × 2 sessions × 0.75 = 9
    expect(phaseMinSessions('adaptacao', 'A', 0, start)).toBe(9)
    // 12 weeks × 3 × 0.75 = 27
    expect(phaseMinSessions('hipertrofia', 'ABC', 2, start)).toBe(27)
  })

  it('próximo passo sobe de nível até o difícil', () => {
    expect(nextStep('hipertrofia', 'ABC', 0).to).toBe('/programas/hipertrofia/ABC')
    expect(nextStep('hipertrofia', 'ABC', 2).to).toBe('/programas/hipertrofia')
    expect(nextStep('adaptacao', 'A', 0).to).toBe('/programas')
  })
})

it('programLabel', () => {
  expect(programLabel('hipertrofia', 'ABC', 1)).toBe('ABC · Hipertrofia · Médio')
})
