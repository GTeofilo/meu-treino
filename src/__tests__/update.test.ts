import { describe, expect, it } from 'vitest'
import { isNewer, parseVersion } from '../update'

describe('versões', () => {
  it('parseVersion', () => {
    expect(parseVersion('v1.0.9')).toEqual([1, 0, 9])
    expect(parseVersion('1.0.10')).toEqual([1, 0, 10])
    expect(parseVersion('dev')).toBeNull()
    expect(parseVersion('site 2026-12-14 · abc1234')).toBeNull()
  })

  it('isNewer compara número a número (1.0.10 > 1.0.9)', () => {
    expect(isNewer('v1.0.10', '1.0.9')).toBe(true)
    expect(isNewer('v1.0.9', '1.0.9')).toBe(false)
    expect(isNewer('v1.0.8', '1.0.9')).toBe(false)
    expect(isNewer('v1.1', '1.0.9')).toBe(true)
  })

  it('build local ou do site nunca pede atualização', () => {
    expect(isNewer('v1.0.9', 'dev')).toBe(false)
  })
})
