// Lee `.obsidian/graph.json` de Obsidian y lo traduce a los ajustes del grafo. Sin dependencia
// de vscode ni de ficheros: recibe el texto. Solo lectura; lo que no se entiende se ignora.
//
// Conversión de fuerzas (cada valor de Obsidian dividido por el suyo por defecto, así el
// grafo por defecto de Obsidian da multiplicadores 1):
//   repelStrength (0-20, def. 10)       → repulsion     = valor / 10
//   linkDistance (30-500, def. 250)     → linkDistance  = valor / 250
//   centerStrength (0-1, def. 0.5187)   → gravity       = valor / 0.5187
//   nodeSizeMultiplier                  → nodeSize      = valor
//   lineSizeMultiplier                  → lineWidth     = valor
// `search` y `hideUnresolved` pasan tal cual; se ignoran `showArrow`, `showTags`, `showAttachments`
// (el grafo nunca dibuja adjuntos) y el alfa de los colores.

import type { GroupRule, NumericKey } from './graphSettings'
import { parseSearch, type SearchQuery } from './searchQuery'

export const OBSIDIAN_GRAPH_FILE = '.obsidian/graph.json'
export const OBSIDIAN_APP_FILE = '.obsidian/app.json'
const DEFAULT_REPEL = 10
const DEFAULT_LINK_DISTANCE = 250
const DEFAULT_CENTER = 0.518713248970312
const MAX_RGB = 0xffffff

export interface ObsidianGraph {
  groups: GroupRule[]
  // Ya convertidos a multiplicadores; sin acotar al rango de los ajustes.
  forces: Partial<Record<NumericKey, number>>
  lineWidth?: number
  showOrphans?: boolean
  search: SearchQuery | null
  hideUnresolved: boolean
  // Consultas que no se pudieron traducir, con el motivo.
  ignored: string[]
}

export function rgbToHex(rgb: number): string | null {
  if (!Number.isInteger(rgb) || rgb < 0 || rgb > MAX_RGB) return null
  return `#${rgb.toString(16).padStart(6, '0')}`
}

function parseGroup(entry: unknown): { rule: GroupRule; unsupported: string[] } | { reason: string; query: string } {
  const { query, color } = (typeof entry === 'object' && entry !== null ? entry : {}) as Record<string, unknown>
  if (typeof query !== 'string') return { reason: 'no query', query: '' }
  const rgb = (color as { rgb?: unknown } | undefined)?.rgb
  const hex = typeof rgb === 'number' ? rgbToHex(rgb) : null
  if (hex === null) return { reason: 'invalid colour', query }
  const { query: parsed, unsupported } = parseSearch(query)
  if (parsed === null) return { reason: 'unsupported query', query }
  return { rule: { query: parsed, label: query.trim(), color: hex }, unsupported }
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function ratio(value: unknown, reference: number): number | undefined {
  const number = finiteNumber(value)
  return number === undefined ? undefined : number / reference
}

function definedOnly(forces: Record<string, number | undefined>): Partial<Record<NumericKey, number>> {
  const defined: Partial<Record<NumericKey, number>> = {}
  for (const [key, value] of Object.entries(forces)) {
    if (value !== undefined) defined[key as NumericKey] = value
  }
  return defined
}

export function parseObsidianGraph(text: string): ObsidianGraph | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const file = raw as Record<string, unknown>
  const groups: GroupRule[] = []
  const ignored: string[] = []
  for (const entry of Array.isArray(file.colorGroups) ? file.colorGroups : []) {
    const parsed = parseGroup(entry)
    if ('rule' in parsed) {
      groups.push(parsed.rule)
      for (const term of parsed.unsupported) ignored.push(`${parsed.rule.label}: unsupported term ${term}`)
    } else ignored.push(`${parsed.query || '(group)'}: ${parsed.reason}`)
  }
  const search = typeof file.search === 'string' ? parseSearch(file.search) : { query: null, unsupported: [] }
  for (const term of search.unsupported) ignored.push(`search: unsupported term ${term}`)
  return {
    groups,
    forces: definedOnly({
      repulsion: ratio(file.repelStrength, DEFAULT_REPEL),
      linkDistance: ratio(file.linkDistance, DEFAULT_LINK_DISTANCE),
      gravity: ratio(file.centerStrength, DEFAULT_CENTER),
      nodeSize: finiteNumber(file.nodeSizeMultiplier),
    }),
    lineWidth: finiteNumber(file.lineSizeMultiplier),
    showOrphans: typeof file.showOrphans === 'boolean' ? file.showOrphans : undefined,
    search: search.query,
    hideUnresolved: file.hideUnresolved === true,
    ignored,
  }
}
