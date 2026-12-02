import { describe, expect, it } from 'vitest'
import { parseObsidianGraph, rgbToHex } from '../src/obsidianGraph'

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

describe('parseObsidianGraph', () => {
  it('translates groups in order with their query as label', () => {
    const parsed = parseObsidianGraph(REAL_SHAPE)
    expect(parsed?.groups).toEqual([
      { query: [[{ kind: 'file', value: '00-Tablero', negated: false }]], label: 'file:"00-Tablero"', color: '#ffffff' },
      { query: [[{ kind: 'path', value: '01-Comun', negated: false }]], label: 'path:"01-Comun"', color: '#95a5a6' },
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
          { query: 'hello', color: { a: 1, rgb: 1 } },
          { query: 'path:ok', color: { a: 1, rgb: 2 } },
          { query: 'path:nocolor' },
          { query: 5, color: { rgb: 1 } },
          null,
          { query: 'path:badrgb', color: { rgb: 'red' } },
        ],
      }),
    )
    expect(parsed?.groups.map((group) => group.label)).toEqual(['path:ok'])
    expect(parsed?.ignored).toHaveLength(5)
  })

  it('reads the search filter and hideUnresolved', () => {
    const parsed = parseObsidianGraph(JSON.stringify({ search: '-path:raw -file:index', hideUnresolved: true }))
    expect(parsed?.hideUnresolved).toBe(true)
    expect(parsed?.search).toEqual([
      [{ kind: 'path', value: 'raw', negated: true }, { kind: 'file', value: 'index', negated: true }],
    ])
  })

  it('logs unsupported terms but keeps the rest of the query', () => {
    const parsed = parseObsidianGraph(JSON.stringify({ search: 'path:wiki hello', colorGroups: [] }))
    expect(parsed?.search).toEqual([[{ kind: 'path', value: 'wiki', negated: false }]])
    expect(parsed?.ignored).toEqual(['search: unsupported term hello'])
  })

  it('tolerates missing and mistyped fields', () => {
    const parsed = parseObsidianGraph(JSON.stringify({ colorGroups: 'x', repelStrength: 'high', showOrphans: 'yes' }))
    expect(parsed).toEqual({
      groups: [], forces: {}, lineWidth: undefined, showOrphans: undefined, search: null, hideUnresolved: false, ignored: [],
    })
  })

  it('returns null for malformed JSON and non-objects', () => {
    expect(parseObsidianGraph('{ nope')).toBeNull()
    expect(parseObsidianGraph('')).toBeNull()
    expect(parseObsidianGraph('[]')).toBeNull()
    expect(parseObsidianGraph('42')).toBeNull()
    expect(parseObsidianGraph('null')).toBeNull()
  })
})
