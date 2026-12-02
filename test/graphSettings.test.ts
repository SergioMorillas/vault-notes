import { describe, expect, it } from 'vitest'
import {
  MAX_GROUP_RULES,
  NUMERIC_SETTINGS,
  defaultSettings,
  isValidColor,
  sanitizeSettings,
  themeVariable,
  validateUpdate,
} from '../src/graphSettings'

describe('isValidColor', () => {
  it('accepts #rrggbb and theme tokens', () => {
    expect(isValidColor('#a1B2c3')).toBe(true)
    expect(isValidColor('charts.blue')).toBe(true)
    expect(isValidColor('terminal.ansiBrightRed')).toBe(true)
  })

  it('rejects anything else', () => {
    for (const bad of ['#fff', '#12345g', 'red', 'rgb(1,2,3)', 'charts.', 'url(x)', 'charts.blue; x', '', 5, null]) {
      expect(isValidColor(bad)).toBe(false)
    }
  })
})

describe('validateUpdate', () => {
  it('accepts numbers inside the range and rejects the rest', () => {
    expect(validateUpdate('nodeSize', 1.5)).toEqual({ ok: true, value: 1.5 })
    expect(validateUpdate('nodeSize', NUMERIC_SETTINGS.nodeSize.max + 0.1).ok).toBe(false)
    expect(validateUpdate('gravity', -1).ok).toBe(false)
    expect(validateUpdate('repulsion', NaN).ok).toBe(false)
    expect(validateUpdate('repulsion', '2').ok).toBe(false)
  })

  it('accepts only known colorBy values', () => {
    expect(validateUpdate('colorBy', 'rules').ok).toBe(true)
    expect(validateUpdate('colorBy', 'rainbow').ok).toBe(false)
  })

  it('rejects unknown keys', () => {
    expect(validateUpdate('vaults', ['/etc']).ok).toBe(false)
    expect(validateUpdate('__proto__', 1).ok).toBe(false)
  })

  it('normalizes valid rules', () => {
    const result = validateUpdate('groups', [{ folder: ' /wiki/ ', prefix: 'MOC ', color: '#112233' }, { color: 'charts.red', folder: '' }])
    expect(result).toEqual({
      ok: true,
      value: [{ folder: 'wiki', prefix: 'MOC ', color: '#112233' }, { color: 'charts.red' }],
    })
  })

  it('rejects the whole list when one rule is invalid', () => {
    expect(validateUpdate('groups', [{ folder: 'a', color: '#112233' }, { folder: 'b', color: 'blue' }]).ok).toBe(false)
    expect(validateUpdate('groups', [{ folder: 5, color: '#112233' }]).ok).toBe(false)
    expect(validateUpdate('groups', [null]).ok).toBe(false)
    expect(validateUpdate('groups', 'wiki').ok).toBe(false)
  })

  it('rejects too many rules and over-long text', () => {
    const rule = { folder: 'a', color: '#112233' }
    expect(validateUpdate('groups', Array(MAX_GROUP_RULES).fill(rule)).ok).toBe(true)
    expect(validateUpdate('groups', Array(MAX_GROUP_RULES + 1).fill(rule)).ok).toBe(false)
    expect(validateUpdate('groups', [{ folder: 'a'.repeat(201), color: '#112233' }]).ok).toBe(false)
  })
})

describe('link opacity floor', () => {
  it('never lets links vanish', () => {
    expect(NUMERIC_SETTINGS.linkOpacity.min).toBeGreaterThanOrEqual(0.25)
    expect(sanitizeSettings({ linkOpacity: 0.01 }).linkOpacity).toBe(NUMERIC_SETTINGS.linkOpacity.min)
    expect(validateUpdate('linkOpacity', 0.1).ok).toBe(false)
  })
})

describe('sanitizeSettings', () => {
  it('returns the defaults for an empty configuration', () => {
    expect(sanitizeSettings({})).toEqual(defaultSettings())
  })

  it('clamps numbers and falls back on junk', () => {
    const settings = sanitizeSettings({ nodeSize: 99, gravity: -3, repulsion: 'high', colorBy: 'x' })
    expect(settings.nodeSize).toBe(NUMERIC_SETTINGS.nodeSize.max)
    expect(settings.gravity).toBe(NUMERIC_SETTINGS.gravity.min)
    expect(settings.repulsion).toBe(1)
    expect(settings.colorBy).toBe('folder')
  })

  it('drops invalid rules and keeps the valid ones', () => {
    const settings = sanitizeSettings({ groups: [{ folder: 'a', color: 'nope' }, { prefix: '2026-', color: '#abcdef' }] })
    expect(settings.groups).toEqual([{ prefix: '2026-', color: '#abcdef' }])
  })
})

describe('themeVariable', () => {
  it('turns a token into its CSS variable', () => {
    expect(themeVariable('charts.blue')).toBe('--vscode-charts-blue')
    expect(themeVariable('terminal.ansiRed')).toBe('--vscode-terminal-ansiRed')
  })
})
