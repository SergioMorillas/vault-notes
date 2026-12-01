import { describe, expect, it } from 'vitest'
import { noteTitle, normalizeNoteName, safeFileStem } from '../src/noteNames'

describe('normalizeNoteName', () => {
  it('adds the extension once and trims', () => {
    expect(normalizeNoteName('  idea ')).toBe('idea.md')
    expect(normalizeNoteName('idea.md')).toBe('idea.md')
  })

  it('rejects empty, hidden and path-like names', () => {
    expect(normalizeNoteName('   ')).toBeNull()
    expect(normalizeNoteName('.oculta')).toBeNull()
    expect(normalizeNoteName('a/b')).toBeNull()
    expect(normalizeNoteName('a\\b')).toBeNull()
  })
})

describe('names', () => {
  it('noteTitle drops the extension', () => {
    expect(noteTitle('idea.md')).toBe('idea')
    expect(noteTitle('idea')).toBe('idea')
  })

  it('safeFileStem replaces characters files do not allow', () => {
    expect(safeFileStem('mi: proyecto/x')).toBe('mi- proyecto-x')
  })
})
