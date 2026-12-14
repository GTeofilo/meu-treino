import { describe, expect, it } from 'vitest'
import { formatClock, formatNumber, parseNumber, youtubeId } from '../utils'

describe('números', () => {
  it('parseNumber aceita vírgula e ponto', () => {
    expect(parseNumber('42,5')).toBe(42.5)
    expect(parseNumber(' 40 ')).toBe(40)
    expect(parseNumber('')).toBeNull()
    expect(parseNumber('abc')).toBeNull()
  })

  it('formatNumber usa vírgula e corta zeros', () => {
    expect(formatNumber(42.5)).toBe('42,5')
    expect(formatNumber(40)).toBe('40')
    expect(formatNumber(null)).toBe('')
  })

  it('formatClock', () => {
    expect(formatClock(90)).toBe('1:30')
    expect(formatClock(-5)).toBe('0:00')
    expect(formatClock(59.2)).toBe('1:00')
  })
})

it('youtubeId reconhece os formatos de link', () => {
  for (const url of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ', 'https://youtube.com/shorts/dQw4w9WgXcQ']) {
    expect(youtubeId(url)).toBe('dQw4w9WgXcQ')
  }
  expect(youtubeId('https://example.com')).toBeNull()
})
