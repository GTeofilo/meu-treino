/** Backup file format (pure checks, no database access). */

export const BACKUP_APP = 'meu-treino'
/** Bump when the stored shape changes in a way older app versions can't read. */
export const BACKUP_VERSION = 1

const TABLES = ['exercises', 'programs', 'workouts', 'sessions', 'sets'] as const

export interface BackupData {
  app: string
  version: number
  exportedAt?: string
  exercises: unknown[]
  programs: unknown[]
  workouts: unknown[]
  sessions: unknown[]
  sets: unknown[]
}

/** Throws a message for the user when the file can't be restored safely. */
export function checkBackup(data: unknown): BackupData {
  const d = data as Partial<Record<string, unknown>> | null
  if (!d || typeof d !== 'object' || d.app !== BACKUP_APP) throw new Error('Arquivo não é um backup deste app.')
  const version = typeof d.version === 'number' ? d.version : NaN
  if (!Number.isInteger(version) || version < 1) throw new Error('Backup sem versão válida.')
  if (version > BACKUP_VERSION) {
    throw new Error('Este backup foi feito por uma versão mais nova do app. Atualize o app e tente de novo.')
  }
  if (!Array.isArray(d.exercises)) throw new Error('Backup incompleto: faltam os exercícios.')
  for (const t of TABLES) {
    if (d[t] != null && !Array.isArray(d[t])) throw new Error(`Backup corrompido: “${t}” não é uma lista.`)
  }
  for (const t of TABLES) {
    for (const row of (d[t] as unknown[] | undefined) ?? []) {
      if (!row || typeof row !== 'object') throw new Error(`Backup corrompido: item inválido em “${t}”.`)
    }
  }
  return {
    app: BACKUP_APP,
    version,
    exportedAt: typeof d.exportedAt === 'string' ? d.exportedAt : undefined,
    exercises: d.exercises,
    programs: (d.programs as unknown[]) ?? [],
    workouts: (d.workouts as unknown[]) ?? [],
    sessions: (d.sessions as unknown[]) ?? [],
    sets: (d.sets as unknown[]) ?? [],
  }
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** What the file holds, shown before restoring it. */
export function summarizeBackup(d: BackupData): string {
  const date = d.exportedAt ? new Date(d.exportedAt) : null
  const when =
    date && !Number.isNaN(date.getTime())
      ? `Backup de ${date.toLocaleDateString('pt-BR')} às ${date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
      : 'Backup sem data'
  const finished = d.sessions.filter((s) => (s as { finishedAt?: number }).finishedAt).length
  const custom = d.exercises.filter((e) => (e as { source?: string }).source === 'custom').length
  return [
    `${when}:`,
    `• ${plural(d.workouts.length, 'treino montado', 'treinos montados')}`,
    `• ${plural(finished, 'treino feito', 'treinos feitos')} no histórico (${plural(d.sets.length, 'série', 'séries')})`,
    `• ${plural(custom, 'exercício próprio', 'exercícios próprios')}`,
  ].join('\n')
}
