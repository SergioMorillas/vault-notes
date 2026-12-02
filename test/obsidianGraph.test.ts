import { describe, expect, it } from 'vitest'
import { parseObsidianGraph, parseQuery, rgbToHex } from '../src/obsidianGraph'

const REAL_SHAPE = JSON.stringify({
  'collapse-filter': true,
  showOrphans: true,
  colorGroups: [
    { query: 'file:"00-Tablero"', color: { a: 1, rgb: 16777215 } },
    { query: 'path:"01-Comun"', color: { a: 1, rgb: 9807270 } },
  ],
  showArrow: false,
  nodeSizeMultiplier: 1.6,
  lineSizeMultiplier: 2,
  centerStrength: 0.45,
  repelStrength: 8.5,
  linkDistance: 250,
})

describe('rgbToHex', () => {
  it('pads to six digits', () => {
    expect(rgbToHex(16777215)).toBe('#ffffff')
    expect(rgbToHex(0)).toBe('#000000')
    expect(rgbToHex(255)).toBe('#0000ff')
    expect(rgbToHex(9807270)).toBe('#95a5a6')
  })

  it('rejects what is not a 24-bit integer', () => {
    expect(rgbToHex(-1)).toBeNull()
    expect(rgbToHex(16777216)).toBeNull()
    expect(rgbToHex(1.5)).toBeNull()
    expect(rgbToHex(Number.NaN)).toBeNull()
  })
})

describe('parseQuery', () => {
  it('reads quoted and bare terms', () => {
    expect(parseQuery('path:"01-Comun"')).toEqual({ path: '01-Comun' })
    expect(parseQuery('path:wiki/ai')).toEqual({ path: 'wiki/ai' })
    expect(parseQuery('file:"00 Tablero"')).toEqual({ file: '00 Tablero' })
  })

  it('normalises tags: no hash, lower case', () => {
    expect(parseQuery('tag:#Project/Alpha')).toEqual({ tag: 'project/alpha' })
    expect(parseQuery('tag:todo')).toEqual({ tag: 'todo' })
  })

  it('requires every term when several are given', () => {
    expect(parseQuery('path:wiki tag:#idea')).toEqual({ path: 'wiki', tag: 'idea' })
  })

  it('rejects what it cannot translate', () => {
    for (const query of ['', 'hello', 'path:a OR path:b', '-path:a', '(path:a)', 'line:(x y)', 'path:a path:b', 'tag:', 'path:""', '/re/']) {
      expect(parseQuery(query), query).toBeNull()
    }
  })
})

describe('parseObsidianGraph', () => {
  it('translates groups in order with their query as label', () => {
    const parsed = parseObsidianGraph(REAL_SHAPE)
    expect(parsed?.groups).toEqual([
      { file: '00-Tablero', label: 'file:"00-Tablero"', color: '#ffffff' },
      { path: '01-Comun', label: 'path:"01-Comun"', color: '#95a5a6' },
    ])
  })

  it('converts forces to multipliers against the Obsidian defaults', () => {
    const parsed = parseObsidianGraph(REAL_SHAPE)
    expect(parsed?.forces.repulsion).toBeCloseTo(0.85)
    expect(parsed?.forces.linkDistance).toBe(1)
    expect(parsed?.forces.gravity).toBeCloseTo(0.8676, 3)
    expect(parsed?.forces.nodeSize).toBe(1.6)
    expect(parsed?.lineWidth).toBe(2)
    expect(parsed?.showOrphans).toBe(true)
  })

  it('skips unsupported or broken groups without failing', () => {
    const parsed = parseObsidianGraph(
      JSON.stringify({
        colorGroups: [
          { query: 'path:a OR path:b', color: { a: 1, rgb: 1 } },
          { query: 'path:ok', color: { a: 1, rgb: 2 } },
          { query: 'path:nocolor' },
          { query: 5, color: { rgb: 1 } },
          null,
          { query: 'path:badrgb', color: { rgb: 'red' } },
        ],
      }),
    )
    expect(parsed?.groups.map((group) => group.path)).toEqual(['ok'])
    expect(parsed?.ignored).toHaveLength(5)
  })

  it('tolerates missing and mistyped fields', () => {
    const parsed = parseObsidianGraph(JSON.stringify({ colorGroups: 'x', repelStrength: 'high', showOrphans: 'yes' }))
    expect(parsed).toEqual({ groups: [], forces: {}, lineWidth: undefined, showOrphans: undefined, ignored: [] })
  })

  it('returns null for malformed JSON and non-objects', () => {
    expect(parseObsidianGraph('{ nope')).toBeNull()
    expect(parseObsidianGraph('')).toBeNull()
    expect(parseObsidianGraph('[]')).toBeNull()
    expect(parseObsidianGraph('42')).toBeNull()
    expect(parseObsidianGraph('null')).toBeNull()
  })
})
