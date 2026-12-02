import { describe, expect, it } from 'vitest'
import { linkNotes } from '../src/graph'
import {
  NO_FILTERS,
  createIgnoreMatcher,
  filterGraph,
  invalidIgnoreEntries,
  parseIgnoreFilters,
  type GraphFilters,
} from '../src/graphFilters'
import { parseSearch } from '../src/searchQuery'

describe('parseIgnoreFilters', () => {
  it('reads userIgnoreFilters and skips what is not a non-empty string', () => {
    const text = JSON.stringify({ userIgnoreFilters: ['raw/', '/^index/', 3, '', null] })
    expect(parseIgnoreFilters(text)).toEqual(['raw/', '/^index/'])
  })

  it('returns nothing for missing field, bad JSON or a non-array', () => {
    expect(parseIgnoreFilters('{}')).toEqual([])
    expect(parseIgnoreFilters('{ nope')).toEqual([])
    expect(parseIgnoreFilters('')).toEqual([])
    expect(parseIgnoreFilters('{"userIgnoreFilters":"raw/"}')).toEqual([])
    expect(parseIgnoreFilters('null')).toEqual([])
  })
})

describe('createIgnoreMatcher', () => {
  it('matches a folder entry by prefix', () => {
    const ignored = createIgnoreMatcher(['raw/'])
    expect(ignored('raw/a.md')).toBe(true)
    expect(ignored('raw/sub/a.md')).toBe(true)
    expect(ignored('wiki/raw/a.md')).toBe(false)
    expect(ignored('rawdata/a.md')).toBe(false)
  })

  it('matches any other entry as a case-sensitive path prefix', () => {
    const ignored = createIgnoreMatcher(['index'])
    expect(ignored('index.md')).toBe(true)
    expect(ignored('index-old.md')).toBe(true)
    expect(ignored('Index.md')).toBe(false)
    expect(ignored('wiki/index.md')).toBe(false)
  })

  it('tests /regex/ entries against the whole relative path', () => {
    const ignored = createIgnoreMatcher(['/(^|\\/)log\\.md$/'])
    expect(ignored('log.md')).toBe(true)
    expect(ignored('wiki/log.md')).toBe(true)
    expect(ignored('wiki/catalog.md')).toBe(false)
  })

  it('skips invalid regexes and reports them', () => {
    const entries = ['/(/', 'raw/']
    expect(invalidIgnoreEntries(entries)).toEqual(['/(/'])
    const ignored = createIgnoreMatcher(entries)
    expect(ignored('raw/a.md')).toBe(true)
    expect(ignored('wiki/a.md')).toBe(false)
  })

  it('ignores nothing without entries', () => {
    expect(createIgnoreMatcher([])('a.md')).toBe(false)
  })
})

const graph = linkNotes([
  { relative: 'wiki/index.md', text: '[[a]] [[b]]' },
  { relative: 'wiki/a.md', text: '[[index]] [[Missing]] #topic' },
  { relative: 'wiki/b.md', text: '[[a]]' },
  { relative: 'raw/c.md', text: '[[a]] [[Hidden]]' },
  { relative: 'log.md', text: '[[a]]' },
])

function keysAfter(filters: Partial<GraphFilters>): string[] {
  const result = filterGraph(graph, { ...NO_FILTERS, ...filters })
  return result.nodes.map((node) => node.key)
}

describe('filterGraph', () => {
  it('returns the same graph when there is nothing to filter', () => {
    expect(filterGraph(graph, NO_FILTERS)).toBe(graph)
  })

  it('drops ignored notes with their edges and renumbers the rest', () => {
    const result = filterGraph(graph, { ...NO_FILTERS, ignore: ['raw/', 'log.md'] })
    const keys = result.nodes.map((node) => node.key)
    expect(keys).not.toContain('raw/c.md')
    expect(keys).not.toContain('log.md')
    for (const [from, to] of result.edges) {
      expect(result.nodes[from]).toBeDefined()
      expect(result.nodes[to]).toBeDefined()
    }
    const aIndex = keys.indexOf('wiki/a.md')
    const indexIndex = keys.indexOf('wiki/index.md')
    expect(result.edges).toContainEqual([Math.min(aIndex, indexIndex), Math.max(aIndex, indexIndex)])
  })

  it('removes ghosts that only the hidden notes linked', () => {
    const keys = keysAfter({ ignore: ['raw/'] })
    expect(keys).not.toContain('ghost:hidden')
    expect(keys).toContain('ghost:missing')
  })

  it('applies the search filter to notes', () => {
    const keys = keysAfter({ search: parseSearch('-file:index -path:raw').query })
    expect(keys).not.toContain('wiki/index.md')
    expect(keys).not.toContain('raw/c.md')
    expect(keys).toContain('wiki/a.md')
  })

  it('supports OR and tags in the search filter', () => {
    const keys = keysAfter({ search: parseSearch('tag:#topic OR path:raw').query })
    expect(keys.filter((key) => !key.startsWith('ghost:'))).toEqual(['wiki/a.md', 'raw/c.md'])
  })

  it('hides every ghost with hideUnresolved', () => {
    const keys = keysAfter({ hideUnresolved: true })
    expect(keys.some((key) => key.startsWith('ghost:'))).toBe(false)
    expect(keys).toHaveLength(5)
  })

  it('does not mutate the original graph', () => {
    const before = graph.nodes.length
    filterGraph(graph, { ...NO_FILTERS, ignore: ['raw/'], hideUnresolved: true })
    expect(graph.nodes).toHaveLength(before)
  })
})
