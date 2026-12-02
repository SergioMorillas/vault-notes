import { describe, expect, it } from 'vitest'
import { parseSearch } from '../src/searchQuery'
import { NO_GROUP, PALETTE, assignGroups, assignPalette, ruleMatches, ruleName, topFolder, type GroupNode } from '../src/page/groups'

function q(text: string) {
  return parseSearch(text).query ?? undefined
}

function note(folder: string, label: string, ghost = false, tags?: string[]): GroupNode {
  return { folder, label, ghost, tags }
}

describe('ruleMatches (Obsidian rules)', () => {
  it('matches path as a case-insensitive substring of the whole path', () => {
    expect(ruleMatches({ query: q('path:01-comun'), color: '#000000' }, note('01-Comun/sub', 'x'))).toBe(true)
    expect(ruleMatches({ query: q('path:comun/x'), color: '#000000' }, note('01-Comun', 'x'))).toBe(true)
    expect(ruleMatches({ query: q('path:webs'), color: '#000000' }, note('10-Otro', 'x'))).toBe(false)
  })

  it('matches file as a substring of the file name only', () => {
    expect(ruleMatches({ query: q('file:Tablero'), color: '#000000' }, note('a', '00-tablero'))).toBe(true)
    expect(ruleMatches({ query: q('file:a'), color: '#000000' }, note('a', 'zzz'))).toBe(false)
  })

  it('matches tags exactly and by nesting, never by string prefix', () => {
    const rule = { query: q('tag:proyecto'), color: '#000000' }
    expect(ruleMatches(rule, note('', 'x', false, ['proyecto']))).toBe(true)
    expect(ruleMatches(rule, note('', 'x', false, ['proyecto/alpha']))).toBe(true)
    expect(ruleMatches(rule, note('', 'x', false, ['proyectos']))).toBe(false)
    expect(ruleMatches(rule, note('', 'x'))).toBe(false)
  })

  it('names a rule by its Obsidian query', () => {
    expect(ruleName({ query: q('path:a'), label: 'path:"a"', color: '#000000' })).toBe('path:"a"')
  })
})

describe('ruleMatches', () => {
  it('matches a folder by path prefix, not by string prefix', () => {
    expect(ruleMatches({ folder: 'wiki', color: '#000000' }, note('wiki/ai', 'x'))).toBe(true)
    expect(ruleMatches({ folder: 'wiki', color: '#000000' }, note('wiki', 'x'))).toBe(true)
    expect(ruleMatches({ folder: 'wiki', color: '#000000' }, note('wikipedia', 'x'))).toBe(false)
    expect(ruleMatches({ folder: 'raw/2024', color: '#000000' }, note('raw/2024/q1', 'x'))).toBe(true)
    expect(ruleMatches({ folder: 'raw/2024', color: '#000000' }, note('raw', 'x'))).toBe(false)
  })

  it('matches a file name prefix ignoring case', () => {
    expect(ruleMatches({ prefix: 'MOC ', color: '#000000' }, note('a', 'moc Kernel'))).toBe(true)
    expect(ruleMatches({ prefix: 'MOC ', color: '#000000' }, note('a', 'The MOC '))).toBe(false)
    expect(ruleMatches({ prefix: '2026-', color: '#000000' }, note('a', '2026-12-01-idea'))).toBe(true)
  })

  it('needs both folder and prefix when both are set', () => {
    const rule = { folder: 'wiki', prefix: 'MOC ', color: '#000000' }
    expect(ruleMatches(rule, note('wiki', 'MOC a'))).toBe(true)
    expect(ruleMatches(rule, note('raw', 'MOC a'))).toBe(false)
    expect(ruleMatches(rule, note('wiki', 'a'))).toBe(false)
  })

  it('never matches a rule with no folder and no prefix', () => {
    expect(ruleMatches({ color: '#000000' }, note('a', 'x'))).toBe(false)
    expect(ruleMatches({ folder: '', prefix: '', color: '#000000' }, note('a', 'x'))).toBe(false)
  })
})

describe('topFolder', () => {
  it('takes the first path segment', () => {
    expect(topFolder('wiki/ai/llm')).toBe('wiki')
    expect(topFolder('wiki')).toBe('wiki')
    expect(topFolder('')).toBe('(root)')
  })
})

describe('assignPalette', () => {
  const names = ['wiki', 'raw', 'notas', 'fuentes', 'tecnologias']

  it('is deterministic and independent of the input order', () => {
    const forward = assignPalette(names)
    const backward = assignPalette([...names].reverse())
    expect([...forward.entries()].sort()).toEqual([...backward.entries()].sort())
  })

  it('gives distinct colours while the palette has room', () => {
    const colors = new Set(assignPalette(names).values())
    expect(colors.size).toBe(names.length)
  })

  it('reuses colours once the palette is exhausted', () => {
    const many = Array.from({ length: PALETTE.length + 3 }, (_, number) => `f${number}`)
    const colors = assignPalette(many)
    expect(colors.size).toBe(many.length)
    expect(new Set(colors.values()).size).toBe(PALETTE.length)
  })

  it('starts with the theme chart colours', () => {
    expect(PALETTE.slice(0, 6)).toEqual(['charts.blue', 'charts.orange', 'charts.green', 'charts.purple', 'charts.red', 'charts.yellow'])
  })
})

describe('assignGroups', () => {
  const nodes = [
    note('wiki/ai', 'MOC AI'),
    note('wiki/ai', 'transformers'),
    note('raw', '2026-01-01-clip'),
    note('', 'index'),
    note('', 'missing', true),
  ]

  it('by folder: one group per top-level folder, ghosts excluded', () => {
    const { groupOf, groups } = assignGroups(nodes, 'folder', [])
    expect(groups.map((group) => [group.name, group.count]).sort()).toEqual([['(root)', 1], ['raw', 1], ['wiki', 2]])
    expect(groupOf[0]).toBe(groupOf[1])
    expect(groupOf[0]).not.toBe(groupOf[2])
    expect(groupOf[4]).toBe(NO_GROUP)
  })

  it('by none: no groups at all', () => {
    const { groupOf, groups } = assignGroups(nodes, 'none', [])
    expect(groups).toEqual([])
    expect(Array.from(groupOf)).toEqual(new Array(5).fill(NO_GROUP))
  })

  it('by rules: first match wins and the rest fall back to folders', () => {
    const rules = [
      { prefix: 'MOC ', color: '#ff0000' },
      { folder: 'wiki', color: '#00ff00' },
    ]
    const { groupOf, groups } = assignGroups(nodes, 'rules', rules)
    expect(groupOf[0]).toBe(0)
    expect(groupOf[1]).toBe(1)
    expect(groups[0]).toMatchObject({ color: '#ff0000', count: 1 })
    expect(groups[1]).toMatchObject({ color: '#00ff00', count: 1 })
    const fallbackNames = groups.slice(2).map((group) => group.name).sort()
    expect(fallbackNames).toEqual(['(root)', 'raw'])
    expect(groupOf[2]).toBeGreaterThanOrEqual(2)
    expect(groupOf[4]).toBe(NO_GROUP)
  })

  it('keeps a stable colour for a folder across different vault subsets', () => {
    const full = assignGroups(nodes, 'folder', []).groups.find((group) => group.name === 'raw')
    const subset = assignGroups([note('raw', 'a')], 'folder', []).groups[0]
    expect(subset.name).toBe('raw')
    expect(full?.color).toBe(subset.color)
  })
})
