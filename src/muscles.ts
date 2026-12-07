export const MUSCLE_GROUPS = [
  'Peito',
  'Costas',
  'Ombros',
  'Trapézio',
  'Bíceps',
  'Tríceps',
  'Antebraço',
  'Quadríceps',
  'Posterior',
  'Glúteos',
  'Adutores',
  'Panturrilha',
  'Abdômen',
  'Outros',
] as const

export type MuscleGroup = (typeof MUSCLE_GROUPS)[number]

/** Maps the free-exercise-db primary muscle names to our groups. */
const LIBRARY_MUSCLE_MAP: Record<string, MuscleGroup> = {
  chest: 'Peito',
  lats: 'Costas',
  'middle back': 'Costas',
  'lower back': 'Costas',
  shoulders: 'Ombros',
  traps: 'Trapézio',
  neck: 'Trapézio',
  biceps: 'Bíceps',
  triceps: 'Tríceps',
  forearms: 'Antebraço',
  quadriceps: 'Quadríceps',
  hamstrings: 'Posterior',
  glutes: 'Glúteos',
  abductors: 'Glúteos',
  adductors: 'Adutores',
  calves: 'Panturrilha',
  abdominals: 'Abdômen',
}

export function mapLibraryMuscle(muscle: string | undefined): MuscleGroup {
  return (muscle && LIBRARY_MUSCLE_MAP[muscle]) || 'Outros'
}
