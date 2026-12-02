import { describe, expect, it } from 'vitest'
import { defaultSettings } from '../src/graphSettings'
import { parseObsidianGraph } from '../src/obsidianGraph'
import { resolveSettings } from '../src/resolveSettings'

const obsidian = parseObsidianGraph(
  JSON.stringify({
    colorGroups: [{ query: 'path:"wiki"', color: { a: 1, rgb: 255 } }],
    repelStrength: 20,
    linkDistance: 500,
    centerStrength: 0,
    nodeSizeMultiplier: 10,
    lineSizeMultiplier: 2,
    showOrphans: false,
  }),
)

describe('resolveSettings', () => {
  it('is the defaults with no file and no explicit values', () => {
    const resolved = resolveSettings({}, null)
    expect(resolved.settings).toEqual(defaultSettings())
    expect(resolved).toMatchObject({ groupsFromObsidian: false, lineWidth: 1, showOrphans: true })
  })

  it('uses the file over the defaults, clamped to the setting ranges', () => {
    const { settings, groupsFromObsidian, lineWidth, showOrphans } = resolveSettings({}, obsidian)
    expect(settings.repulsion).toBe(2)
    expect(settings.linkDistance).toBe(2)
    expect(settings.gravity).toBe(0)
    expect(settings.nodeSize).toBe(3)
    expect(settings.colorBy).toBe('rules')
    expect(settings.groups[0].label).toBe('path:"wiki"')
    expect(groupsFromObsidian).toBe(true)
    expect(lineWidth).toBe(2)
    expect(showOrphans).toBe(false)
  })

  it('carries the Obsidian filters, with ignore patterns from app.json', () => {
    const withSearch = parseObsidianGraph(JSON.stringify({ search: '-file:index', hideUnresolved: true }))
    const { filters } = resolveSettings({}, withSearch, ['raw/'])
    expect(filters).toEqual({
      ignore: ['raw/'],
      search: [[{ kind: 'file', value: 'index', negated: true }]],
      hideUnresolved: true,
    })
    expect(resolveSettings({}, null).filters).toEqual({ ignore: [], search: null, hideUnresolved: false })
  })

  it('lets an explicit VS Code value win over the file', () => {
    const { settings } = resolveSettings({ repulsion: 0.5, nodeSize: 1 }, obsidian)
    expect(settings.repulsion).toBe(0.5)
    expect(settings.nodeSize).toBe(1)
    expect(settings.linkDistance).toBe(2)
  })

  it('keeps the user groups when colorBy is explicit', () => {
    const mine = [{ folder: 'raw', color: '#112233' }]
    const resolved = resolveSettings({ colorBy: 'rules', groups: mine }, obsidian)
    expect(resolved.settings.groups).toEqual(mine)
    expect(resolved.groupsFromObsidian).toBe(false)
    const none = resolveSettings({ colorBy: 'none' }, obsidian)
    expect(none.settings.colorBy).toBe('none')
    expect(none.groupsFromObsidian).toBe(false)
  })

  it('does not switch to rules when the file has no usable groups', () => {
    const empty = parseObsidianGraph('{"colorGroups": [{"query": "a OR b", "color": {"rgb": 1}}]}')
    expect(resolveSettings({}, empty).settings.colorBy).toBe('folder')
  })
})
