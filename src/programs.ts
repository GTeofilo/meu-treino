/**
 * Ready-made programs: Goal → Split → Level (Fácil, Médio, Difícil).
 *
 * Evidence used (reviewed Dec 2026):
 *  - ACSM Position Stand 2026 (update of 2009, 137 systematic reviews): train every major muscle
 *    at least 2x/week; ~10 sets per muscle per week for hypertrophy; ~80% 1RM, 2–3+ sets for
 *    strength; training to failure, machines vs free weights and complex periodization make no
 *    consistent difference for the average adult.
 *  - Pelland et al. 2024 dose–response meta-regressions: diminishing returns with more weekly
 *    sets (sharper for strength); per-session volume above ~10–12 sets per muscle adds little.
 *  - Singer/Schoenfeld 2024 meta-analysis: small hypertrophy benefit for rest > 60 s, little
 *    beyond ~90 s; Schoenfeld 2016: 3 min > 1 min in trained men.
 *  - ACSM 2009: muscular endurance with 40–60% 1RM, > 15 reps and short rest (< 90 s).
 *  - Weight loss (ACSM 2009, Donnelly): 150–250 min/week of moderate activity = modest loss,
 *    > 250 min/week = clinically significant; during a calorie deficit resistance training that
 *    keeps loads and volume (≈ hypertrophy training) preserves lean mass better than "light and fast".
 *  - Exercise choice: seated leg curl > lying leg curl for hamstring growth (Maeo 2021); overhead
 *    triceps work favours the long head (Maeo 2022); dips, upright rows, behind-the-neck presses
 *    and hanging leg raises are left out (shoulder/lumbar stress); core work follows spine-sparing
 *    stability exercises (plank, side plank, dead bug, Pallof press).
 */
import type { WorkoutItem } from './db'
import { uid } from './utils'

export type Level = 0 | 1 | 2
export type GoalId = 'adaptacao' | 'hipertrofia' | 'forca' | 'emagrecimento' | 'resistencia'
export type SplitId = 'A' | 'AB' | 'ABC' | 'ABCD' | 'ABCDE'
export type Fit = 'rec' | 'ok' | 'no'

export const LEVELS: { name: string; time: string; requirement: string }[] = [
  {
    name: 'Fácil',
    time: '0 a 6 meses de treino',
    requirement: 'Para quem está começando ou treina há menos de 6 meses. Mais máquinas, cargas leves a moderadas e treinos mais curtos.',
  },
  {
    name: 'Médio',
    time: 'a partir de 6 meses de treino',
    requirement: 'Para quem treina há pelo menos 6 meses com regularidade (3x por semana ou mais) e tem boa técnica nos exercícios básicos.',
  },
  {
    name: 'Difícil',
    time: 'a partir de 2 anos de treino',
    requirement:
      'Para quem treina há 2 anos ou mais e domina agachamento, supino, remada, barra fixa e terra romeno. Mais volume, cargas altas e treinos mais longos.',
  },
]

/** Older programs were saved with a 4th level (Avançado 2): treat it as Difícil. */
const lvl = (level: number): Level => Math.max(0, Math.min(2, level)) as Level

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
      'Cargas leves e foco em aprender os movimentos. Use por 4 a 8 semanas e depois troque para o seu objetivo (hipertrofia, força…) no nível Fácil.',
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
      'A “memória muscular” faz a força voltar rápido, mas tendões e articulações precisam de algumas semanas. Use por 2 a 3 semanas e depois volte ao seu objetivo no nível em que estava (Médio ou Difícil).',
  },
]

/** Options offered for a goal (same 3 for all; adaptation names them differently). */
export function levelsFor(_goal: GoalId): Level[] {
  return [0, 1, 2]
}

export function levelInfo(goal: GoalId, level: Level): LevelInfo {
  if (goal === 'adaptacao') return ADAPTATION_LEVELS[lvl(level)]
  const lv = LEVELS[lvl(level)]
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
    description: 'Perda de gordura preservando a massa muscular. Musculação com cargas desafiadoras (quem emagrece é a dieta + o cardio; a musculação segura o músculo) e mais cardio.',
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

const PRESCRIPTIONS: Record<GoalId, [Prescription, Prescription, Prescription]> = {
  adaptacao: [
    P([2, '15', 60], [2, '15', 45], [2, 45], 'Carga leve: termine cada série sentindo que faria mais 4 a 5 repetições. O foco é a técnica.'),
    P([3, '12-15', 60], [2, '15', 45], [2, 45], 'Carga moderada: termine cada série com 3 a 4 repetições sobrando. Suba a carga aos poucos, semana a semana.'),
    P([3, '12', 75], [3, '12-15', 60], [3, 45], 'Carga moderada: termine cada série com 3 repetições sobrando, mesmo que pareça fácil. Não tente bater recordes nesta fase.'),
  ],
  hipertrofia: [
    P([3, '10-12', 90], [2, '12-15', 60], [2, 45], 'Termine cada série sentindo que faria mais 3 repetições. Nada de ir até a falha nesta fase.'),
    P([3, '8-12', 120], [3, '10-15', 75], [3, 45], 'Termine cada série com cerca de 2 repetições sobrando.'),
    P([4, '6-10', 150], [3, '10-15', 90], [3, 45], 'Termine as séries com 1 a 2 repetições sobrando. Ir até a falha não traz ganho extra e aumenta a fadiga.'),
  ],
  forca: [
    P([3, '8-10', 120], [2, '10-12', 60], [2, 60], 'Carga moderada (60–70% da máxima) para construir técnica: termine as séries com 3 repetições sobrando.'),
    P([4, '5-6', 150], [3, '8-12', 75], [3, 60], 'Carga alta (cerca de 80% da máxima) no exercício principal de cada treino, com 2 repetições sobrando. Nunca sacrifique a técnica pela carga.'),
    P([4, '3-5', 180], [3, '8-12', 75], [3, 60], 'Carga muito alta (85–90% da máxima) no exercício principal, com 1 a 2 repetições sobrando; os demais são complementares, com carga moderada. Faça 2 a 3 séries de aproximação e use travas de segurança ou um parceiro no supino e no agachamento.'),
  ],
  emagrecimento: [
    P([3, '10-12', 60], [2, '12-15', 45], [2, 30], 'Termine cada série com 3 repetições sobrando. Mantenha as cargas: é o que segura o músculo enquanto a dieta e o cardio tiram a gordura.'),
    P([3, '8-12', 75], [3, '12-15', 45], [3, 30], 'Termine cada série com cerca de 2 repetições sobrando e não diminua as cargas durante a dieta.'),
    P([4, '8-12', 90], [3, '12-15', 60], [3, 30], 'Termine as séries com 1 a 2 repetições sobrando. Cargas o mais altas possível para preservar músculo no déficit calórico (ideal: déficit de até ~500 kcal por dia).'),
  ],
  resistencia: [
    P([2, '15-20', 45], [2, '15-20', 30], [2, 30], 'Carga leve (40–60% da máxima): termine cada série com 3 repetições sobrando.'),
    P([3, '15-20', 45], [3, '15-20', 30], [3, 30], 'Termine cada série com 2 repetições sobrando, com descanso curto.'),
    P([3, '15-25', 30], [3, '20-25', 30], [3, 30], 'Termine as séries com 1 a 2 repetições sobrando. Descanso curto para trabalhar a resistência à fadiga; pode fazer os isolados em circuito.'),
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

export const CARDIO_RX: Record<GoalId, [CardioPlan, CardioPlan, CardioPlan]> = {
  adaptacao: [
    C(10, 15, 'Leve', LOW_IMPACT, 'Em todos os treinos', 'Comece leve e aumente aos poucos até chegar a 150 min por semana de atividade moderada (meta de saúde da OMS).'),
    C(15, 20, 'Moderado', LOW_IMPACT, 'Em todos os treinos', 'Cerca de 60 a 100 min por semana, somando com caminhadas no dia a dia.'),
    C(20, 25, 'Moderado', ANY, 'Em todos os treinos', 'Cerca de 80 a 120 min por semana.'),
  ],
  hipertrofia: [
    C(10, 15, 'Moderado', LOW_IMPACT, '2 a 3x por semana', 'Cerca de 30 a 45 min por semana: o suficiente para a saúde do coração sem atrapalhar o ganho de massa.'),
    C(15, 20, 'Moderado', LOW_IMPACT, '2 a 3x por semana', 'Cerca de 45 a 60 min por semana. Faça depois da musculação, nunca antes.'),
    C(15, 20, 'Moderado', LOW_IMPACT, '3x por semana', 'Cerca de 45 a 60 min por semana. Prefira bike ou elíptico nos dias de perna, que têm menos impacto.'),
  ],
  forca: [
    C(10, 10, 'Leve', LOW_IMPACT, '2 a 3x por semana', 'Cerca de 20 a 30 min por semana, só para a saúde cardiovascular.'),
    C(10, 15, 'Leve', LOW_IMPACT, '2 a 3x por semana', 'Cerca de 30 a 45 min por semana, em ritmo leve.'),
    C(10, 15, 'Leve', LOW_IMPACT, '2 a 3x por semana', 'Cerca de 30 a 45 min por semana. Evite intervalados intensos antes de treinos pesados de perna.'),
  ],
  emagrecimento: [
    C(15, 20, 'Moderado', LOW_IMPACT, 'Em todos os treinos', 'Meta: chegar a 150 min por semana de atividade moderada (OMS), somando o cardio e as caminhadas do dia a dia.'),
    C(20, 30, 'Moderado', LOW_IMPACT, 'Em todos os treinos', 'Meta: 150 a 250 min por semana de atividade moderada.'),
    C(25, 35, 'Moderado ou intervalado', ANY, 'Em todos os treinos', 'Meta: mais de 250 min por semana, faixa ligada a uma perda de peso significativa (ACSM). Em até 2 dias pode trocar pelo intervalado.', HIIT),
  ],
  resistencia: [
    C(15, 20, 'Moderado', LOW_IMPACT, 'Em todos os treinos', 'Meta: 150 min por semana de atividade moderada.'),
    C(20, 25, 'Moderado', ANY, 'Em todos os treinos', 'Meta: 150 a 200 min por semana.'),
    C(20, 30, 'Moderado ou intervalado', ANY, 'Em todos os treinos', 'Meta: 150 a 250 min por semana, com 1 a 2 sessões de intervalado.', HIIT),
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
  const p = PRESCRIPTIONS[goal][lvl(level)]
  return {
    compound: `${p.C.sets} × ${p.C.reps} · descanso ${formatRest(p.C.rest)}`,
    isolation: `${p.I.sets} × ${p.I.reps} · descanso ${formatRest(p.I.rest)}`,
    effort: p.effort,
    cardio: CARDIO_RX[goal][lvl(level)],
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
  /** Last level that includes it (default 2). */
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

// Legs: 1 squat pattern + 1 hinge + glutes + quads/hamstrings isolation; seated curl (Maeo 2021).
const LEG_DAY: TemplateWorkout = {
  focus: 'Pernas e glúteos',
  exercises: [
    c(X.squat, { easy: X.legPress }),
    c(X.rdl, { from: 1 }),
    c(X.legPress, { from: 1, until: 1 }),
    c(X.splitSquat, { from: 2 }),
    c(X.hipThrust, { from: 1 }),
    i(X.legExt),
    i(X.seatedCurl),
    i(X.bridge, { until: 0 }),
    i(X.calf),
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
          i(X.lateral, { from: 1 }),
          k(X.plank, '20-40s'),
        ],
      },
    ],
  },
  {
    id: 'AB',
    name: 'AB · Superior e inferior',
    days: '2 a 4x por semana, alternando A, B, A, B',
    description: 'A trabalha a parte de cima do corpo e B as pernas e o core. Treinando 4x por semana, cada músculo é trabalhado 2 vezes, como recomenda o ACSM.',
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
          i(X.rope, { until: 0 }),
          i(X.overheadRope, { from: 1 }),
        ],
      },
      {
        focus: 'Inferiores e core',
        exercises: [
          c(X.squat, { easy: X.legPress }),
          c(X.rdl, { from: 1 }),
          c(X.legPress, { from: 1, until: 1 }),
          c(X.hipThrust, { from: 1 }),
          i(X.legExt),
          i(X.seatedCurl),
          i(X.bridge, { until: 0 }),
          i(X.calf),
          k(X.plank, '30-45s'),
          k(X.pallof, '10-12 por lado', { from: 1 }),
        ],
      },
    ],
  },
  {
    id: 'ABC',
    name: 'ABC · Empurrar, puxar e pernas',
    days: '3x por semana (cada músculo 1x) ou 6x, ABC ABC (cada músculo 2x, no Difícil)',
    description: 'A: peito, ombros e tríceps. B: costas e bíceps. C: pernas. É a divisão mais usada nas academias. Feita 3x por semana cada músculo é treinado só 1 vez; feita 6x, 2 vezes.',
    workouts: [
      {
        focus: 'Peito, ombros e tríceps',
        exercises: [
          c(X.bench, { easy: X.chestMachine }),
          c(X.inclineDb),
          c(X.dbPress, { easy: X.machinePress }),
          i(X.butterfly, { from: 1 }),
          i(X.lateral),
          i(X.rope),
          i(X.overheadRope, { from: 1 }),
        ],
      },
      {
        focus: 'Costas e bíceps',
        exercises: [
          c(X.pullups, { from: 2 }),
          c(X.pulldown, { until: 1 }),
          c(X.cableRow, { easy: X.machineRow }),
          c(X.dbRow, { from: 1, until: 1 }),
          c(X.barbellRow, { from: 2 }),
          i(X.revFly),
          i(X.curl, { easy: X.cableCurl }),
          i(X.hammer, { from: 1 }),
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
    description: 'A: peito e tríceps. B: costas e bíceps. C: pernas. D: ombros e core. Mais volume por músculo em cada treino, mas cada um é trabalhado só 1 vez por semana (o ACSM recomenda pelo menos 2).',
    workouts: [
      {
        focus: 'Peito e tríceps',
        exercises: [
          c(X.bench, { easy: X.chestMachine }),
          c(X.inclineDb),
          i(X.butterfly),
          i(X.rope),
          i(X.overheadRope, { from: 1 }),
        ],
      },
      {
        focus: 'Costas e bíceps',
        exercises: [
          c(X.pullups, { from: 2 }),
          c(X.pulldown, { until: 1 }),
          c(X.cableRow, { easy: X.machineRow }),
          c(X.dbRow, { from: 1, until: 1 }),
          c(X.barbellRow, { from: 2 }),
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
    description: 'Um grupo muscular por dia: peito, costas, pernas, ombros e braços. Cada músculo é trabalhado só 1 vez por semana (o ACSM recomenda pelo menos 2). Exige boa recuperação: só para o nível Difícil.',
    workouts: [
      {
        focus: 'Peito',
        exercises: [
          c(X.bench, { easy: X.chestMachine }),
          c(X.inclineDb),
          i(X.butterfly, { until: 1 }),
          i(X.crossover, { from: 2 }),
        ],
      },
      {
        focus: 'Costas',
        exercises: [
          c(X.pullups, { from: 2 }),
          c(X.pulldown, { until: 1 }),
          c(X.cableRow, { easy: X.machineRow }),
          c(X.dbRow, { from: 1, until: 1 }),
          c(X.barbellRow, { from: 2 }),
          i(X.backExt, { reps: '12-15' }),
        ],
      },
      LEG_DAY,
      {
        focus: 'Ombros e trapézio',
        exercises: [
          c(X.dbPress, { easy: X.machinePress }),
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
          c(X.closeBench, { from: 2 }),
          i(X.curl, { easy: X.cableCurl }),
          i(X.overheadRope),
          i(X.hammer),
          i(X.rope, { from: 1 }),
          i(X.preacher, { from: 2 }),
          k(X.plank, '30-60s'),
          k(X.pallof, '10-12 por lado', { from: 1 }),
          k(X.sidePlank, '20-40s por lado', { from: 2 }),
        ],
      },
    ],
  },
]

/* ------------------------------------------------------------------ */
/* Suitability                                                          */
/* ------------------------------------------------------------------ */

// ACSM 2026: each muscle at least 2x/week, so the 1x/week splits (ABCD, ABCDE) are "possible", not recommended.
const SPLIT_FIT: Record<SplitId, [Fit, Fit, Fit]> = {
  A: ['rec', 'rec', 'ok'],
  AB: ['rec', 'rec', 'rec'],
  ABC: ['ok', 'rec', 'rec'],
  ABCD: ['no', 'ok', 'ok'],
  ABCDE: ['no', 'no', 'ok'],
}

/** Upper bound per goal: e.g. adaptation only makes sense with full-body/AB. */
const GOAL_CAP: Record<GoalId, Partial<Record<SplitId, Fit>>> = {
  adaptacao: { ABC: 'no', ABCD: 'no', ABCDE: 'no' },
  hipertrofia: {},
  forca: { ABCDE: 'no' },
  emagrecimento: {},
  resistencia: {},
}

const RANK: Record<Fit, number> = { no: 0, ok: 1, rec: 2 }

export function fitFor(goal: GoalId, split: SplitId, level: Level): Fit {
  // Adaptation: full body or AB fits every starting point (short phase, moderate volume).
  if (goal === 'adaptacao') return split === 'A' || split === 'AB' ? 'rec' : 'no'
  const base = SPLIT_FIT[split][lvl(level)]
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

export function buildProgram(goal: GoalId, splitId: SplitId, rawLevel: Level): BuiltWorkout[] {
  const level = lvl(rawLevel)
  const split = SPLITS.find((s) => s.id === splitId)!
  const rx = PRESCRIPTIONS[goal][level]
  return split.workouts.map((w, idx) => {
    const letter = 'ABCDE'[idx]
    let warmedUp = false
    let compounds = 0
    const items = w.exercises
      .filter((e) => level >= (e.from ?? 0) && level <= (e.until ?? 2))
      .map((e): WorkoutItem => {
        let dose = rx[e.role]
        // Only the first multi-joint lifts of a session get the main (heaviest) dose: 1 in strength
        // programs (the main lift: squat, bench, pulldown…), 2 otherwise. The others are accessories:
        // at most 3 sets, ≤ 2 min rest (keeps sessions ≈ 60–90 min and very heavy work on safe lifts).
        if (e.role === 'C' && ++compounds > (goal === 'forca' ? 1 : 2)) {
          dose = { sets: Math.min(dose.sets, 3), reps: goal === 'forca' && level > 0 ? '6-8' : dose.reps, rest: Math.min(dose.rest, 120) }
        }
        // Full body is done 2–3x/week: 3 sets per exercise are enough (and keep it short).
        const sets = splitId === 'A' ? Math.min(dose.sets, 3) : dose.sets
        const exerciseId = e.easy && level === 0 ? e.easy : e.id
        const item: WorkoutItem = {
          uid: uid(),
          exerciseId,
          sets,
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

/* ------------------------------------------------------------------ */
/* Phase: how long to stay in a program and when to move on             */
/* ------------------------------------------------------------------ */
/*
 * Duration follows the level time requirements: Fácil until 6 months of training, Médio until
 * 2 years (6 + 18 months), Difícil in 12-week cycles (a common mesocycle length, ending with a
 * lighter week). Adaptation phases: 4–8 weeks from zero, shorter when returning.
 * Calendar days count (weekends and missed days included); the minimum to move on is 75% of
 * the sessions the split plans per week, counting only sessions done Monday to Friday.
 */

const DAY = 86400000

/** Planned sessions per week used for the minimum (lower end of each split's range). */
const SESSIONS_PER_WEEK: Record<SplitId, number> = { A: 2, AB: 2, ABC: 3, ABCD: 3, ABCDE: 4 }

export function phaseEnd(goal: GoalId, level: Level, start: number): number {
  const l = lvl(level)
  if (goal === 'adaptacao') return start + [6, 4, 3][l] * 7 * DAY
  if (l === 2) return start + 12 * 7 * DAY
  const d = new Date(start)
  d.setMonth(d.getMonth() + (l === 0 ? 6 : 18))
  return d.getTime()
}

export function phaseDurationLabel(goal: GoalId, level: Level): string {
  const l = lvl(level)
  if (goal === 'adaptacao') return `${[6, 4, 3][l]} semanas`
  return l === 0 ? '6 meses' : l === 1 ? '18 meses' : 'ciclos de 12 semanas'
}

export function phaseMinSessions(goal: GoalId, split: SplitId, level: Level, start = 0): number {
  const weeks = (phaseEnd(goal, level, start) - start) / (7 * DAY)
  return Math.ceil(weeks * SESSIONS_PER_WEEK[split] * 0.75)
}

export function sessionsPerWeekMin(split: SplitId): number {
  return SESSIONS_PER_WEEK[split]
}

/** What to do when the phase is complete. `to` is a route to pick the next program. */
export function nextStep(goal: GoalId, split: SplitId, level: Level): { text: string; to: string; button: string } {
  const l = lvl(level)
  if (goal === 'adaptacao') {
    return l === 0
      ? { text: 'Adaptação concluída! Agora escolha o seu objetivo (hipertrofia, força, emagrecimento…) no nível Fácil.', to: '/programas', button: 'Escolher objetivo' }
      : {
          text: `Retorno concluído! Volte ao seu objetivo no nível em que estava (${l === 1 ? 'Fácil ou Médio' : 'Médio ou Difícil'}).`,
          to: '/programas',
          button: 'Escolher objetivo',
        }
  }
  if (l < 2) {
    const next = LEVELS[l + 1].name
    return { text: `Fase concluída! O próximo passo recomendado é o nível ${next}.`, to: `/programas/${goal}/${split}`, button: `Ir para o ${next}` }
  }
  return {
    text: 'Ciclo de 12 semanas concluído! Faça 1 semana mais leve (metade das séries, mesma carga) e recomece o ciclo, ou varie a divisão e os exercícios.',
    to: `/programas/${goal}`,
    button: 'Variar a divisão',
  }
}
