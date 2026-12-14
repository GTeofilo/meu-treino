import { describe, expect, it } from 'vitest'
import { BACKUP_APP, BACKUP_VERSION, checkBackup } from '../backup'

const valid = { app: BACKUP_APP, version: 1, exercises: [{ id: 'a' }], programs: [], workouts: [{ id: 1 }], sessions: [], sets: [] }

describe('checkBackup', () => {
  it('aceita um backup válido', () => {
    expect(checkBackup(valid).workouts).toHaveLength(1)
  })

  it('preenche listas ausentes com vazio', () => {
    const d = checkBackup({ app: BACKUP_APP, version: 1, exercises: [] })
    expect(d.sets).toEqual([])
  })

  it('recusa arquivo de outro app', () => {
    expect(() => checkBackup({ ...valid, app: 'outro' })).toThrow('não é um backup')
    expect(() => checkBackup(null)).toThrow('não é um backup')
  })

  it('recusa backup de versão mais nova do app', () => {
    expect(() => checkBackup({ ...valid, version: BACKUP_VERSION + 1 })).toThrow('versão mais nova')
  })

  it('recusa backup sem versão', () => {
    const { version: _v, ...rest } = valid
    expect(() => checkBackup(rest)).toThrow('versão')
  })

  it('recusa tabelas corrompidas', () => {
    expect(() => checkBackup({ ...valid, sets: {} })).toThrow('corrompido')
    expect(() => checkBackup({ ...valid, sessions: [null] })).toThrow('corrompido')
  })
})
