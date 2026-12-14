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

describe('cores do tema', async () => {
  const { hexToHsl, hslToHex, normalizeHex } = await import('../appearance')

  it('normalizeHex aceita hex válido e recusa o resto', () => {
    expect(normalizeHex('#C6F432')).toBe('#c6f432')
    expect(normalizeHex('#abc')).toBe('#aabbcc')
    expect(normalizeHex('#11223380')).toBe('#112233')
    for (const bad of ['', 'transparent', 'rgb(1,2,3)', '#12345', null, undefined, 42]) expect(normalizeHex(bad)).toBeNull()
  })

  it('hsl ↔ hex', () => {
    expect(hslToHex(0, 100, 50)).toBe('#ff0000')
    expect(hslToHex(120, 100, 25)).toBe('#008000')
    expect(hexToHsl('#ff0000')).toEqual([0, 100, 50])
    // Round trip stays within a few units per channel (HSL is rounded to integers).
    const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
    const back = channels(hslToHex(...hexToHsl('#3dd6f5')))
    channels('#3dd6f5').forEach((c, i) => expect(Math.abs(c - back[i])).toBeLessThanOrEqual(3))
  })
})
