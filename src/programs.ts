/**
 * Ready-made programs: Goal → Split → Level.
 *
 * The prescriptions follow the ACSM position stands on resistance training
 * (2009 "Progression models" and the 2026 update):
 *  - novices 2–3 sessions/week, intermediates 3–4, advanced 4–5 (2009);
 *  - ≥2 sessions/week per muscle and ≥10 sets/week for hypertrophy (2026);
 *  - 8–12 reps for novices, heavier loads (≥80% 1RM, few reps, longer rest) for strength;
 *  - multi-joint before single-joint exercises, large before small muscle groups;
 *  - training to failure gives no consistent extra benefit, so sets stop short of it (RIR).
 * Injury risk is kept low by using machine/cable variations for beginners, leaving
 * reps in reserve, avoiding high-risk lifts (upright row, behind-the-neck press,
 * conventional deadlift for novices) and adding spine-neutral core work.
 */
import type { WorkoutItem } from './db'
import { uid } from './utils'

export type Level = 0 | 1 | 2 | 3
export type GoalId = 'adaptacao' | 'hipertrofia' | 'forca' | 'emagrecimento' | 'resistencia'
export type SplitId = 'A' | 'AB' | 'ABC' | 'ABCD' | 'ABCDE'
export type Fit = 'rec' | 'ok' | 'no'

export const LEVELS: { name: string; time: string; requirement: string }[] = [
  {
    name: 'Iniciante',
    time: '0 a 6 meses de treino',
    requirement: 'Para quem está começando, voltando depois de muito tempo parado ou treina há menos de 6 meses.',
  },
  {
    name: 'Intermediário',
    time: 'a partir de 6 meses de treino',
    requirement: 'Recomendado após pelo menos 6 meses treinando de forma regular (3x por semana ou mais) e com boa técnica nos exercícios básicos.',
  },
  {
    name: 'Avançado',
    time: 'a partir de 2 anos de treino',
    requirement: 'Recomendado após 2 anos ou mais de treino consistente, com técnica dominada em agachamento, supino, remadas e terra romeno.',
  },
  {
    name: 'Avançado 2',
    time: 'a partir de 3 a 4 anos de treino',
    requirement: 'Recomendado após 3 a 4 anos de treino, quando o nível Avançado parou de dar resultado e sono, alimentação e recuperação estão em dia.',
  },
]

export interface LevelInfo {
  name: string
  /** Heading of the warning box, e.g. "⏱ Tempo de academia recomendado: …". */
  heading: string
  requirement: string
}

/**
 * Adaptation is for starting out or coming back after a break, so its options are
 * "where you are coming from" instead of training levels. People who trained before
 * regain faster ("muscle memory"), so their phase is shorter and a bit heavier.
 * Uses levels 0–2 (prescriptions below are indexed the same way).
 */
const ADAPTATION_LEVELS: LevelInfo[] = [
  {
    name: 'Começando do zero',
    heading: '⏱ Para quem nunca treinou ou treina há menos de 6 meses',
    requirement:
      'Cargas leves e foco em aprender os movimentos. Use por 4 a 8 semanas e depois troque para o seu objetivo (hipertrofia, força…) no nível Iniciante.',
  },
  {
    name: 'Retorno: treinava até 2 anos',
    heading: '⏱ Para quem parou depois de 6 meses a 2 anos de treino',
    requirement:
      'Volta ao ritmo sem pressa: carga moderada, sempre com repetições sobrando. Use por 3 a 4 semanas e depois volte ao seu objetivo no nível em que estava.',
  },
  {
    name: 'Retorno: treinava 2 anos ou mais',
    heading: '⏱ Para quem parou depois de 2 anos ou mais de treino',
    requirement:
      'A “memória muscular” faz a força voltar rápido, mas tendões e articulações precisam de algumas semanas. Use por 2 a 3 semanas e depois volte ao seu objetivo no nível em que estava (Avançado ou Avançado 2).',
  },
]

const ALL_LEVELS: Level[] = [0, 1, 2, 3]

/** Options offered for a goal (adaptation has 3, the others 4). */
export function levelsFor(goal: GoalId): Level[] {
  return goal === 'adaptacao' ? [0, 1, 2] : ALL_LEVELS
}

export function levelInfo(goal: GoalId, level: Level): LevelInfo {
  if (goal === 'adaptacao') return ADAPTATION_LEVELS[Math.min(level, 2)]
  const lv = LEVELS[level]
  return { name: lv.name, heading: `⏱ Tempo de academia recomendado: ${lv.time}`, requirement: lv.requirement }
}

export const GOALS: { id: GoalId; name: string; description: string }[] = [
  {
    id: 'adaptacao',
    name: 'Adaptação',
    description: 'Primeiras semanas na academia ou retorno após pausa. Cargas leves, foco em aprender os movimentos e preparar articulações e tendões.',
  },
  {
    id: 'hipertrofia',
    name: 'Hipertrofia',
    description: 'Ganho de massa muscular. Volume moderado a alto, de 6 a 15 repetições, terminando as séries perto da falha.',
  },
  {
    id: 'forca',
    name: 'Força',
    description: 'Ficar mais forte nos exercícios básicos. Poucas repetições com cargas mais altas e descansos longos.',
  },
  {
    id: 'emagrecimento',
    name: 'Emagrecimento',
    description: 'Perda de gordura preservando a massa muscular. Musculação com descansos curtos e cardio após o treino.',
  },
  {
    id: 'resistencia',
    name: 'Resistência muscular',
    description: 'Condicionamento e resistência à fadiga. Muitas repetições, cargas leves e descansos curtos.',
  },
]

/* ------------------------------------------------------------------ */
/* Prescription per goal and level                                     */
/* ------------------------------------------------------------------ */

interface Dose {
  sets: number
  reps: string
  rest: number
}
interface Prescription {
  /** Multi-joint exercises. */
  C: Dose
  /** Single-joint exercises. */
  I: Dose
  /** Core / stability exercises (reps usually overridden per exercise). */
  K: Dose
  /** How close to failure: reps in reserve. */
  effort: string
}

const P = (C: [number, string, number], I: [number, string, number], K: [number, number], effort: string): Prescription => ({
  C: { sets: C[0], reps: C[1], rest: C[2] },
  I: { sets: I[0], reps: I[1], rest: I[2] },
  K: { sets: K[0], reps: '', rest: K[1] },
  effort,
})

const PRESCRIPTIONS: Record<GoalId, [Prescription, Prescription, Prescription, Prescription]> = {
  adaptacao: [
    P([2, '15', 60], [2, '15', 45], [2, 45], 'Carga leve: termine cada série sentindo que faria mais 4 a 5 repetições. O foco é a técnica.'),
    P([3, '12-15', 60], [2, '15', 45], [2, 45], 'Carga moderada: termine cada série com 3 a 4 repetições sobrando. Suba a carga aos poucos, semana a semana.'),
    P([3, '12', 75], [3, '12-15', 60], [3, 45], 'Carga moderada: termine cada série com 3 repetições sobrando, mesmo que pareça fácil. Não tente bater recordes nesta fase.'),
    P([3, '12', 75], [3, '12-15', 60], [3, 45], 'Carga moderada: termine cada série com 3 repetições sobrando.'),
  ],
  hipertrofia: [
    P([3, '10-12', 90], [2, '12-15', 60], [2, 45], 'Termine cada série sentindo que faria mais 3 repetições. Nada de ir até a falha nesta fase.'),
    P([3, '8-12', 90], [3, '10-12', 60], [3, 45], 'Termine cada série com cerca de 2 repetições sobrando.'),
    P([4, '6-10', 120], [3, '10-15', 75], [3, 45], 'Termine as séries com 1 a 2 repetições sobrando.'),
    P([4, '6-10', 150], [4, '8-12', 90], [3, 45], 'Multiarticulares com 1 repetição sobrando. Nos isolados, a última série pode ir até a falha (com técnica perfeita).'),
  ],
  forca: [
    P([3, '8-10', 120], [2, '10-12', 60], [2, 60], 'Carga moderada para construir técnica: termine as séries com 3 repetições sobrando.'),
    P([4, '5-6', 150], [3, '8-10', 90], [3, 60], 'Carga alta nos multiarticulares, com 2 repetições sobrando. Nunca sacrifique a técnica pela carga.'),
    P([5, '4-6', 180], [3, '8-10', 90], [3, 60], 'Carga alta (cerca de 80–85% da máxima) com 1 a 2 repetições sobrando. Use um parceiro ou travas de segurança no supino e no agachamento.'),
    P([5, '3-5', 210], [3, '6-10', 90], [3, 60], 'Carga muito alta (85–90% da máxima) com 1 repetição sobrando. Faça 2 a 3 séries de aproximação antes da primeira série válida.'),
  ],
  emagrecimento: [
    P([2, '12-15', 45], [2, '15', 45], [2, 30], 'Termine cada série com 3 repetições sobrando. Mantenha o ritmo: descanso curto.'),
    P([3, '12-15', 45], [3, '15', 30], [3, 30], 'Termine cada série com cerca de 2 repetições sobrando, com descansos curtos.'),
    P([3, '10-12', 60], [3, '12-15', 45], [3, 30], 'Termine as séries com 2 repetições sobrando. Manter cargas desafiadoras ajuda a preservar a massa muscular no déficit calórico.'),
    P([4, '10-12', 60], [3, '15', 30], [3, 30], 'Termine as séries com 1 a 2 repetições sobrando. Mantenha as cargas o mais altas possível para preservar músculo.'),
  ],
  resistencia: [
    P([2, '15-20', 45], [2, '15-20', 30], [2, 30], 'Carga leve: termine cada série com 3 repetições sobrando.'),
    P([3, '15-20', 45], [3, '15-20', 30], [3, 30], 'Termine cada série com 2 repetições sobrando.'),
    P([3, '15-20', 30], [3, '20', 30], [3, 30], 'Termine as séries com 2 repetições sobrando, com descanso curto.'),
    P([4, '15-20', 30], [3, '20-25', 30], [3, 30], 'Termine as séries com 1 a 2 repetições sobrando. Descanso curto para trabalhar a resistência à fadiga.'),
  ],
}

/* ------------------------------------------------------------------ */
/* Aerobic block per goal and level                                    */
/* ------------------------------------------------------------------ */
/*
 * WHO/ACSM: 150–300 min/week of moderate aerobic activity (or 75–150 vigorous) for health,
 * the upper end for fat loss. For hypertrophy/strength, cardio is kept short, low impact and
 * after the weights to limit the "interference effect" of concurrent training.
 * Low-impact machines (bike, elliptical, incline walk) are preferred for beginners.
 */

export interface CardioPlan {
  /** Recommended duration range in minutes. */
  min: number
  max: number
  intensity: 'Leve' | 'Moderado' | 'Moderado ou intervalado'
  modality: string
  /** Optional interval protocol for advanced levels. */
  protocol?: string
  /** Weekly target and why. */
  weekly: string
  /** Times per week. */
  frequency: string
}

const LOW_IMPACT = 'Bike, elíptico ou caminhada inclinada na esteira'
const ANY = 'Bike, elíptico, esteira (caminhada inclinada ou corrida leve) ou remo'
const HIIT = 'Intervalado: 5 min leve, depois 30 s forte + 90 s leve (repita 6 a 8x) e 3 min leve'

const C = (min: number, max: number, intensity: CardioPlan['intensity'], modality: string, frequency: string, weekly: string, protocol?: string): CardioPlan => ({
  min, max, intensity, modality, frequency, weekly, protocol,
})

export const CARDIO_RX: Record<GoalId, [CardioPlan, CardioPlan, CardioPlan, CardioPlan]> = {
  adaptacao: [
    C(10, 15, 'Leve', LOW_IMPACT, 'Em todos os treinos', 'Comece leve e aumente aos poucos até chegar a 150 min por semana de atividade moderada (meta de saúde da OMS).'),
    C(15, 20, 'Moderado', LOW_IMPACT, 'Em todos os treinos', 'Cerca de 60 a 100 min por semana, somando com caminhadas no dia a dia.'),
    C(20, 25, 'Moderado', ANY, 'Em todos os treinos', 'Cerca de 80 a 120 min por semana.'),
    C(20, 25, 'Moderado', ANY, 'Em todos os treinos', 'Cerca de 80 a 120 min por semana.'),
  ],
  hipertrofia: [
    C(10, 15, 'Moderado', LOW_IMPACT, '2 a 3x por semana', 'Cerca de 30 a 45 min por semana: o suficiente para a saúde do coração sem atrapalhar o ganho de massa.'),
    C(15, 20, 'Moderado', LOW_IMPACT, '2 a 3x por semana', 'Cerca de 45 a 60 min por semana. Faça depois da musculação, nunca antes.'),
    C(15, 20, 'Moderado', LOW_IMPACT, '3x por semana', 'Cerca de 45 a 60 min por semana. Prefira bike ou elíptico nos dias de perna, que têm menos impacto.'),
    C(20, 25, 'Moderado', LOW_IMPACT, '3x por semana', 'Cerca de 60 a 75 min por semana. Mais que isso pode atrapalhar a recuperação e o ganho de massa.'),
  ],
  forca: [
    C(10, 10, 'Leve', LOW_IMPACT, '2 a 3x por semana', 'Cerca de 20 a 30 min por semana, só para a saúde cardiovascular.'),
    C(10, 15, 'Leve', LOW_IMPACT, '2 a 3x por semana', 'Cerca de 30 a 45 min por semana, em ritmo leve.'),
    C(10, 15, 'Leve', LOW_IMPACT, '2 a 3x por semana', 'Cerca de 30 a 45 min por semana. Evite intervalados intensos antes de treinos pesados de perna.'),
    C(10, 15, 'Leve', LOW_IMPACT, '2 a 3x por semana', 'Cerca de 30 a 45 min por semana. Cardio leve ajuda na recuperação entre treinos pesados.'),
  ],
  emagrecimento: [
    C(15, 20, 'Moderado', LOW_IMPACT, 'Em todos os treinos', 'Meta: chegar a 150 min por semana de atividade moderada (OMS), somando o cardio e as caminhadas do dia a dia.'),
    C(20, 30, 'Moderado', LOW_IMPACT, 'Em todos os treinos', 'Meta: 150 a 200 min por semana de atividade moderada.'),
    C(25, 35, 'Moderado ou intervalado', ANY, 'Em todos os treinos', 'Meta: 200 a 300 min por semana. Em até 2 dias pode trocar pelo intervalado.', HIIT),
    C(30, 40, 'Moderado ou intervalado', ANY, 'Em todos os treinos', 'Meta: 250 a 300 min por semana. Em até 2 dias pode trocar pelo intervalado.', HIIT),
  ],
  resistencia: [
    C(15, 20, 'Moderado', LOW_IMPACT, 'Em todos os treinos', 'Meta: 150 min por semana de atividade moderada.'),
    C(20, 25, 'Moderado', ANY, 'Em todos os treinos', 'Meta: 150 a 200 min por semana.'),
    C(20, 30, 'Moderado ou intervalado', ANY, 'Em todos os treinos', 'Meta: 150 a 250 min por semana, com 1 a 2 sessões de intervalado.', HIIT),
    C(25, 35, 'Moderado ou intervalado', ANY, 'Em todos os treinos', 'Meta: 200 a 300 min por semana, com até 2 sessões de intervalado.', HIIT),
  ],
}

export const INTENSITY_HELP: Record<CardioPlan['intensity'], string> = {
  Leve: 'Leve: dá para conversar e até cantar. Respiração tranquila.',
  Moderado: 'Moderado: dá para conversar, mas não cantar. Respiração acelerada, cerca de 60 a 70% da frequência cardíaca máxima.',
  'Moderado ou intervalado':
    'Moderado: dá para conversar, mas não cantar. No intervalado, os trechos fortes devem deixar difícil falar mais que poucas palavras.',
}

export function cardioMinutes(c: Pick<CardioPlan, 'min' | 'max'>): string {
  return c.min === c.max ? `${c.min} min` : `${c.min} a ${c.max} min`
}

const PROGRESSION =
  'Progressão: quando completar todas as séries no topo da faixa de repetições com boa técnica, aumente a carga em 2 a 10% no próximo treino.'

const WARMUP = 'Aquecimento: 5 a 10 min de cardio leve + 1 a 2 séries leves deste exercício antes das séries válidas.'

export function levelSummary(goal: GoalId, level: Level) {
  const p = PRESCRIPTIONS[goal][level]
  return {
    compound: `${p.C.sets} × ${p.C.reps} · descanso ${formatRest(p.C.rest)}`,
    isolation: `${p.I.sets} × ${p.I.reps} · descanso ${formatRest(p.I.rest)}`,
    effort: p.effort,
    cardio: CARDIO_RX[goal][level],
  }
}

function formatRest(sec: number) {
  return sec % 60 === 0 ? `${sec / 60} min` : sec > 60 ? `${Math.floor(sec / 60)}min${sec % 60}s` : `${sec}s`
}

/* ------------------------------------------------------------------ */
/* Splits                                                               */
/* ------------------------------------------------------------------ */

type Role = 'C' | 'I' | 'K'
interface TemplateExercise {
  id: string
  role: Role
  /** First level that includes it (default 0). */
  from?: Level
  /** Last level that includes it (default 3). */
  until?: Level
  /** Safer variation used by beginners instead of `id`. */
  easy?: string
  /** Rep/time override, for core exercises. */
  reps?: string
}
interface TemplateWorkout {
  focus: string
  exercises: TemplateExercise[]
}
interface SplitTemplate {
  id: SplitId
  name: string
  days: string
  description: string
  workouts: TemplateWorkout[]
}

const c = (id: string, o: Partial<TemplateExercise> = {}): TemplateExercise => ({ id, role: 'C', ...o })
const i = (id: string, o: Partial<TemplateExercise> = {}): TemplateExercise => ({ id, role: 'I', ...o })
const k = (id: string, reps: string, o: Partial<TemplateExercise> = {}): TemplateExercise => ({ id, role: 'K', reps, ...o })

const X = {
  bench: 'Barbell_Bench_Press_-_Medium_Grip',
  chestMachine: 'Leverage_Chest_Press',
  inclineDb: 'Incline_Dumbbell_Press',
  butterfly: 'Butterfly',
  crossover: 'Cable_Crossover',
  inclineFly: 'Incline_Dumbbell_Flyes',
  closeBench: 'Close-Grip_Barbell_Bench_Press',
  pulldown: 'Wide-Grip_Lat_Pulldown',
  pulldownClose: 'Close-Grip_Front_Lat_Pulldown',
  pullups: 'Pullups',
  cableRow: 'Seated_Cable_Rows',
  machineRow: 'Leverage_Iso_Row',
  dbRow: 'One-Arm_Dumbbell_Row',
  barbellRow: 'Bent_Over_Barbell_Row',
  tbar: 'T-Bar_Row_with_Handle',
  backExt: 'Hyperextensions_Back_Extensions',
  dbPress: 'Dumbbell_Shoulder_Press',
  machinePress: 'Machine_Shoulder_Military_Press',
  arnold: 'Arnold_Dumbbell_Press',
  lateral: 'Side_Lateral_Raise',
  cableLateral: 'Cable_Seated_Lateral_Raise',
  revFly: 'Reverse_Machine_Flyes',
  facePull: 'Face_Pull',
  shrug: 'Barbell_Shrug',
  curl: 'Barbell_Curl',
  cableCurl: 'Standing_Biceps_Cable_Curl',
  dbCurl: 'Dumbbell_Bicep_Curl',
  hammer: 'Hammer_Curls',
  inclineCurl: 'Incline_Dumbbell_Curl',
  preacher: 'Preacher_Curl',
  rope: 'Triceps_Pushdown_-_Rope_Attachment',
  pushdown: 'Triceps_Pushdown',
  overheadRope: 'Cable_Rope_Overhead_Triceps_Extension',
  overheadDb: 'Standing_Dumbbell_Triceps_Extension',
  dips: 'Dips_-_Triceps_Version',
  squat: 'Barbell_Squat',
  legPress: 'Leg_Press',
  rdl: 'Romanian_Deadlift',
  legExt: 'Leg_Extensions',
  lyingCurl: 'Lying_Leg_Curls',
  seatedCurl: 'Seated_Leg_Curl',
  hipThrust: 'Barbell_Hip_Thrust',
  bridge: 'Butt_Lift_Bridge',
  splitSquat: 'Split_Squat_with_Dumbbells',
  abductor: 'Thigh_Abductor',
  calf: 'Standing_Calf_Raises',
  seatedCalf: 'Seated_Calf_Raise',
  plank: 'Plank',
  sidePlank: 'Side_Bridge',
  deadBug: 'Dead_Bug',
  pallof: 'Pallof_Press',
  legRaise: 'Hanging_Leg_Raise',
}

const LEG_DAY: TemplateWorkout = {
  focus: 'Pernas e glúteos',
  exercises: [
    c(X.squat, { easy: X.legPress }),
    c(X.legPress, { from: 1 }),
    c(X.rdl, { from: 1 }),
    c(X.hipThrust, { from: 1 }),
    c(X.splitSquat, { from: 2 }),
    i(X.legExt),
    i(X.lyingCurl),
    i(X.bridge, { until: 0 }),
    i(X.abductor, { from: 2 }),
    i(X.calf),
    i(X.seatedCalf, { from: 3 }),
    k(X.plank, '30-45s'),
  ],
}

export const SPLITS: SplitTemplate[] = [
  {
    id: 'A',
    name: 'A · Corpo inteiro',
    days: '2 a 3x por semana, com 1 dia de descanso entre os treinos',
    description: 'Um único treino que trabalha o corpo todo. Cada músculo é treinado 2 a 3 vezes por semana. É a melhor opção para começar ou para quem tem poucos dias livres.',
    workouts: [
      {
        focus: 'Corpo inteiro',
        exercises: [
          c(X.squat, { easy: X.legPress }),
          c(X.bench, { easy: X.chestMachine }),
          c(X.pulldown),
          c(X.rdl, { from: 1 }),
          c(X.cableRow, { easy: X.machineRow }),
          c(X.dbPress, { from: 1 }),
          i(X.seatedCurl),
          i(X.lateral, { from: 2 }),
          i(X.dbCurl, { from: 3 }),
          i(X.rope, { from: 3 }),
          k(X.plank, '20-40s'),
        ],
      },
    ],
  },
  {
    id: 'AB',
    name: 'AB · Superior e inferior',
    days: '2 a 4x por semana, alternando A, B, A, B',
    description: 'A trabalha a parte de cima do corpo e B as pernas e o core. Treinando 4x por semana, cada músculo é trabalhado 2 vezes, o que favorece hipertrofia e força.',
    workouts: [
      {
        focus: 'Superiores: peito, costas, ombros e braços',
        exercises: [
          c(X.bench, { easy: X.chestMachine }),
          c(X.pulldown),
          c(X.inclineDb, { from: 1 }),
          c(X.cableRow, { easy: X.machineRow }),
          c(X.dbPress, { easy: X.machinePress }),
          i(X.lateral, { from: 1 }),
          i(X.facePull, { from: 2 }),
          i(X.dbCurl),
          i(X.rope),
          i(X.hammer, { from: 3 }),
          i(X.overheadDb, { from: 3 }),
        ],
      },
      {
        focus: 'Inferiores e core',
        exercises: [
          c(X.squat, { easy: X.legPress }),
          c(X.rdl, { from: 1 }),
          c(X.legPress, { from: 1 }),
          c(X.hipThrust, { from: 1 }),
          c(X.splitSquat, { from: 2 }),
          i(X.legExt),
          i(X.seatedCurl),
          i(X.bridge, { until: 0 }),
          i(X.calf),
          k(X.plank, '30-45s'),
          k(X.pallof, '10-12 por lado', { from: 2 }),
        ],
      },
    ],
  },
  {
    id: 'ABC',
    name: 'ABC · Empurrar, puxar e pernas',
    days: '3x por semana (ou 6x: ABC ABC, no avançado)',
    description: 'A: peito, ombros e tríceps. B: costas e bíceps. C: pernas. É a divisão mais usada nas academias. Feita 6x por semana, cada músculo é treinado 2 vezes.',
    workouts: [
      {
        focus: 'Peito, ombros e tríceps',
        exercises: [
          c(X.bench, { easy: X.chestMachine }),
          c(X.inclineDb),
          c(X.dbPress, { easy: X.machinePress }),
          i(X.butterfly, { from: 1 }),
          i(X.crossover, { from: 3 }),
          i(X.lateral),
          i(X.cableLateral, { from: 3 }),
          i(X.rope),
          i(X.overheadRope, { from: 2 }),
        ],
      },
      {
        focus: 'Costas e bíceps',
        exercises: [
          c(X.pullups, { from: 3 }),
          c(X.pulldown),
          c(X.cableRow, { easy: X.machineRow }),
          c(X.dbRow, { from: 1 }),
          c(X.barbellRow, { from: 2 }),
          i(X.revFly),
          i(X.curl, { easy: X.cableCurl }),
          i(X.hammer, { from: 1 }),
          i(X.inclineCurl, { from: 3 }),
          i(X.backExt, { reps: '12-15' }),
          k(X.deadBug, '8-10 por lado', { until: 1 }),
        ],
      },
      LEG_DAY,
    ],
  },
  {
    id: 'ABCD',
    name: 'ABCD · 4 treinos',
    days: '4x por semana',
    description: 'A: peito e tríceps. B: costas e bíceps. C: pernas. D: ombros e core. Mais volume por músculo em cada treino, cada um trabalhado 1 vez por semana.',
    workouts: [
      {
        focus: 'Peito e tríceps',
        exercises: [
          c(X.bench, { easy: X.chestMachine }),
          c(X.inclineDb),
          c(X.closeBench, { from: 3 }),
          i(X.butterfly),
          i(X.crossover, { from: 2 }),
          i(X.rope),
          i(X.overheadRope, { from: 1 }),
          i(X.pushdown, { from: 2 }),
        ],
      },
      {
        focus: 'Costas e bíceps',
        exercises: [
          c(X.pulldown),
          c(X.cableRow, { easy: X.machineRow }),
          c(X.dbRow, { from: 1 }),
          c(X.barbellRow, { from: 2 }),
          c(X.pulldownClose, { from: 3 }),
          i(X.backExt, { reps: '12-15' }),
          i(X.curl, { easy: X.cableCurl }),
          i(X.hammer, { from: 1 }),
          i(X.inclineCurl, { from: 2 }),
        ],
      },
      LEG_DAY,
      {
        focus: 'Ombros, trapézio e core',
        exercises: [
          c(X.dbPress, { easy: X.machinePress }),
          c(X.arnold, { from: 3 }),
          i(X.lateral),
          i(X.cableLateral, { from: 2 }),
          i(X.revFly),
          i(X.facePull, { from: 1 }),
          i(X.shrug, { from: 1 }),
          k(X.plank, '30-60s'),
          k(X.pallof, '10-12 por lado', { from: 1 }),
          k(X.sidePlank, '20-40s por lado', { from: 2 }),
        ],
      },
    ],
  },
  {
    id: 'ABCDE',
    name: 'ABCDE · 5 treinos',
    days: '5x por semana',
    description: 'Um grupo muscular por dia: peito, costas, pernas, ombros e braços. Alto volume por treino, cada músculo trabalhado 1 vez por semana. Exige boa recuperação: indicado para avançados.',
    workouts: [
      {
        focus: 'Peito',
        exercises: [
          c(X.bench, { easy: X.chestMachine }),
          c(X.inclineDb),
          c(X.chestMachine, { from: 2 }),
          i(X.butterfly),
          i(X.crossover, { from: 1 }),
          i(X.inclineFly, { from: 3 }),
        ],
      },
      {
        focus: 'Costas',
        exercises: [
          c(X.pullups, { from: 3 }),
          c(X.pulldown),
          c(X.cableRow, { easy: X.machineRow }),
          c(X.dbRow, { from: 1 }),
          c(X.barbellRow, { from: 2 }),
          c(X.tbar, { from: 3 }),
          i(X.backExt, { reps: '12-15' }),
        ],
      },
      LEG_DAY,
      {
        focus: 'Ombros e trapézio',
        exercises: [
          c(X.dbPress, { easy: X.machinePress }),
          c(X.arnold, { from: 2 }),
          i(X.lateral),
          i(X.cableLateral, { from: 1 }),
          i(X.revFly),
          i(X.facePull, { from: 1 }),
          i(X.shrug, { from: 2 }),
        ],
      },
      {
        focus: 'Braços e core',
        exercises: [
          i(X.curl, { easy: X.cableCurl }),
          i(X.rope),
          i(X.hammer),
          i(X.overheadRope),
          i(X.preacher, { from: 2 }),
          i(X.pushdown, { from: 2 }),
          i(X.inclineCurl, { from: 3 }),
          c(X.dips, { from: 3 }),
          k(X.plank, '30-60s'),
          k(X.pallof, '10-12 por lado', { from: 1 }),
          k(X.legRaise, '10-15', { from: 3 }),
        ],
      },
    ],
  },
]

/* ------------------------------------------------------------------ */
/* Suitability                                                          */
/* ------------------------------------------------------------------ */

const SPLIT_FIT: Record<SplitId, [Fit, Fit, Fit, Fit]> = {
  A: ['rec', 'rec', 'ok', 'ok'],
  AB: ['rec', 'rec', 'rec', 'ok'],
  ABC: ['ok', 'rec', 'rec', 'rec'],
  ABCD: ['no', 'ok', 'rec', 'rec'],
  ABCDE: ['no', 'no', 'ok', 'rec'],
}

/** Upper bound per goal: e.g. adaptation only makes sense with full-body/AB. */
const GOAL_CAP: Record<GoalId, Partial<Record<SplitId, Fit>>> = {
  adaptacao: { ABC: 'no', ABCD: 'no', ABCDE: 'no' },
  hipertrofia: {},
  forca: { ABCD: 'ok', ABCDE: 'no' },
  emagrecimento: { ABCD: 'ok', ABCDE: 'ok' },
  resistencia: { ABCD: 'ok', ABCDE: 'ok' },
}

const RANK: Record<Fit, number> = { no: 0, ok: 1, rec: 2 }

export function fitFor(goal: GoalId, split: SplitId, level: Level): Fit {
  // Adaptation: full body or AB fits every starting point (short phase, moderate volume).
  if (goal === 'adaptacao') return split === 'A' || split === 'AB' ? 'rec' : 'no'
  const base = SPLIT_FIT[split][level]
  const cap = GOAL_CAP[goal][split] ?? 'rec'
  return RANK[cap] < RANK[base] ? cap : base
}

export const FIT_LABEL: Record<Fit, string> = { rec: 'Recomendado', ok: 'Possível', no: 'Não recomendado' }

/* ------------------------------------------------------------------ */
/* Build                                                                */
/* ------------------------------------------------------------------ */

export interface BuiltWorkout {
  letter: string
  name: string
  focus: string
  items: WorkoutItem[]
  cardio: CardioPlan
  guidance: string
}

export function programLabel(goal: GoalId, split: SplitId, level: Level) {
  return `${split} · ${GOALS.find((g) => g.id === goal)!.name} · ${levelInfo(goal, level).name}`
}

export function buildProgram(goal: GoalId, splitId: SplitId, level: Level): BuiltWorkout[] {
  const split = SPLITS.find((s) => s.id === splitId)!
  const rx = PRESCRIPTIONS[goal][level]
  return split.workouts.map((w, idx) => {
    const letter = 'ABCDE'[idx]
    let warmedUp = false
    const items = w.exercises
      .filter((e) => level >= (e.from ?? 0) && level <= (e.until ?? 3))
      .map((e): WorkoutItem => {
        const dose = rx[e.role]
        const exerciseId = e.easy && level === 0 ? e.easy : e.id
        const item: WorkoutItem = {
          uid: uid(),
          exerciseId,
          sets: dose.sets,
          reps: e.reps ?? dose.reps,
          restSec: dose.rest,
        }
        if (!warmedUp && e.role === 'C') {
          item.notes = WARMUP
          warmedUp = true
        }
        return item
      })
    if (!warmedUp && items[0]) items[0].notes = WARMUP
    return {
      letter,
      name: `Treino ${letter}`,
      focus: w.focus,
      items,
      cardio: CARDIO_RX[goal][level],
      guidance: `${rx.effort} ${PROGRESSION}`,
    }
  })
}

/** All exercise ids referenced by templates, used to check the catalogue. */
export function templateExerciseIds(): string[] {
  return [...new Set(SPLITS.flatMap((s) => s.workouts.flatMap((w) => w.exercises.flatMap((e) => [e.id, e.easy ?? e.id]))))]
}
