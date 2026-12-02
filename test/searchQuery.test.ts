import { describe, expect, it } from 'vitest'
import { matchesSearch, parseSearch, searchUsesTags } from '../src/searchQuery'

function matches(query: string, folder: string, label: string, tags: string[] = []): boolean {
  const parsed = parseSearch(query).query
  expect(parsed, query).not.toBeNull()
  return matchesSearch(parsed ?? [], { folder, label, tags })
}

describe('parseSearch', () => {
  it('reads quoted and bare terms', () => {
    expect(parseSearch('path:"01-Comun"').query).toEqual([[{ kind: 'path', value: '01-Comun', negated: false }]])
    expect(parseSearch('path:wiki/ai').query).toEqual([[{ kind: 'path', value: 'wiki/ai', negated: false }]])
    expect(parseSearch('file:"00 Tablero"').query).toEqual([[{ kind: 'file', value: '00 Tablero', negated: false }]])
  })

  it('normalises tags: no hash, lower case', () => {
    expect(parseSearch('tag:#Project/Alpha').query).toEqual([[{ kind: 'tag', value: 'project/alpha', negated: false }]])
  })

  it('treats spaces as AND and OR as the alternative separator', () => {
    const { query } = parseSearch('path:a file:b OR tag:c')
    expect(query?.map((terms) => terms.map((term) => term.kind))).toEqual([['path', 'file'], ['tag']])
  })

  it('reads negation on bare and quoted values', () => {
    expect(parseSearch('-path:raw').query).toEqual([[{ kind: 'path', value: 'raw', negated: true }]])
    expect(parseSearch('-file:"my note"').query).toEqual([[{ kind: 'file', value: 'my note', negated: true }]])
  })

  it('reports unsupported terms and keeps the supported ones', () => {
    const parsed = parseSearch('path:a hello (x) /re/ -"word"')
    expect(parsed.query).toEqual([[{ kind: 'path', value: 'a', negated: false }]])
    expect(parsed.unsupported).toEqual(['hello', '(x)', '/re/', '-"word"'])
  })

  it('returns no query for empty text, empty values and only-unsupported input', () => {
    for (const text of ['', '   ', 'tag:', 'path:""', 'hello', 'OR']) {
      expect(parseSearch(text).query, text).toBeNull()
    }
  })

  it('drops an alternative made only of unsupported terms', () => {
    expect(parseSearch('hello OR path:a').query).toEqual([[{ kind: 'path', value: 'a', negated: false }]])
  })
})

describe('matchesSearch', () => {
  it('matches path as a case-insensitive substring of the full path with extension', () => {
    expect(matches('path:comun/x', '01-Comun', 'x')).toBe(true)
    expect(matches('path:x.md', '01-Comun', 'x')).toBe(true)
    expect(matches('path:webs', '10-Otro', 'x')).toBe(false)
  })

  it('matches file against the file name only', () => {
    expect(matches('file:index', 'wiki', 'Index')).toBe(true)
    expect(matches('file:wiki', 'wiki', 'Index')).toBe(false)
  })

  it('matches tags exactly or nested, never by string prefix', () => {
    expect(matches('tag:#proyecto', '', 'x', ['proyecto/alpha'])).toBe(true)
    expect(matches('tag:#proyecto', '', 'x', ['proyectos'])).toBe(false)
  })

  it('applies negation, AND and OR', () => {
    expect(matches('-path:raw', 'raw', 'x')).toBe(false)
    expect(matches('-path:raw', 'wiki', 'x')).toBe(true)
    expect(matches('path:wiki -file:index', 'wiki', 'index')).toBe(false)
    expect(matches('path:raw OR path:fuentes', 'fuentes', 'x')).toBe(true)
    expect(matches('path:raw OR path:fuentes', 'wiki', 'x')).toBe(false)
  })
})

describe('searchUsesTags', () => {
  it('detects tag terms in any alternative', () => {
    expect(searchUsesTags(parseSearch('path:a OR tag:b').query)).toBe(true)
    expect(searchUsesTags(parseSearch('path:a').query)).toBe(false)
    expect(searchUsesTags(null)).toBe(false)
  })
})
