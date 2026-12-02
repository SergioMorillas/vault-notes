import { describe, expect, it } from 'vitest'
import { extractTags } from '../src/tags'

describe('extractTags', () => {
  it('reads inline tags in lower case without the hash', () => {
    expect(extractTags('texto #Idea y #proyecto/alpha-1\n#otra')).toEqual(['idea', 'proyecto/alpha-1', 'otra'])
  })

  it('ignores headings, numbers, urls and mid-word hashes', () => {
    expect(extractTags('# Título\n## Otro\nitem #1 y a#b y http://x.com/#frag')).toEqual([])
  })

  it('ignores code fences and inline code', () => {
    expect(extractTags('```\n#nope\n```\nreal #si y `#no`')).toEqual(['si'])
  })

  it('reads frontmatter lists in every form', () => {
    expect(extractTags('---\ntags: [A, b]\n---\ncuerpo')).toEqual(['a', 'b'])
    expect(extractTags('---\ntags: uno, dos\n---\n')).toEqual(['uno', 'dos'])
    expect(extractTags('---\ntags:\n  - x\n  - "y/z"\ntitle: t\n  - no\n---\n')).toEqual(['x', 'y/z'])
    expect(extractTags('---\ntag: solo\n---\n')).toEqual(['solo'])
  })

  it('does not read a frontmatter that never closes, nor tags without a start fence', () => {
    expect(extractTags('---\ntags: [a]\nsin cierre')).toEqual([])
    expect(extractTags('hola\n---\ntags: [a]\n---\n')).toEqual([])
  })

  it('has no duplicates', () => {
    expect(extractTags('---\ntags: [a]\n---\n#a #A')).toEqual(['a'])
  })
})
