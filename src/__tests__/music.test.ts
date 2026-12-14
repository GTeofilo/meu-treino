// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest'
import { loadPlaylist, savePlaylist } from '../music'

beforeEach(() => localStorage.clear())

it('salva e remove o link da playlist', () => {
  expect(savePlaylist('  https://open.spotify.com/playlist/abc  ')).toBe('https://open.spotify.com/playlist/abc')
  expect(loadPlaylist()).toBe('https://open.spotify.com/playlist/abc')
  expect(savePlaylist('')).toBe('')
  expect(loadPlaylist()).toBe('')
})

it('recusa texto que não é link', () => {
  expect(() => savePlaylist('minha playlist')).toThrow('https://')
  expect(() => savePlaylist('javascript:alert(1)')).toThrow()
})
