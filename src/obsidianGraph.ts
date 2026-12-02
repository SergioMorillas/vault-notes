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
// Se ignoran `showArrow`, `showTags`, `showAttachments`, `hideUnresolved`, `search` y el alfa de los colores.

import type { GroupRule, NumericKey } from './graphSettings'

export const OBSIDIAN_GRAPH_FILE = '.obsidian/graph.json'
const DEFAULT_REPEL = 10
const DEFAULT_LINK_DISTANCE = 250
const DEFAULT_CENTER = 0.518713248970312
const MAX_RGB = 0xffffff
const QUERY_TERM = /^(path|file|tag):(?:"([^"]*)"|(\S+))/

export interface ObsidianGraph {
  groups: GroupRule[]
  // Ya convertidos a multiplicadores; sin acotar al rango de los ajustes.
  forces: Partial<Record<NumericKey, number>>
  lineWidth?: number
  showOrphans?: boolean
  // Consultas que no se pudieron traducir, con el motivo.
  ignored: string[]
}

export function rgbToHex(rgb: number): string | null {
  if (!Number.isInteger(rgb) || rgb < 0 || rgb > MAX_RGB) return null
  return `#${rgb.toString(16).padStart(6, '0')}`
}

type Term = 'path' | 'file' | 'tag'

// Admite términos `path:`, `file:` y `tag:` separados por espacios (se exigen todos), uno por tipo.
// OR, negaciones, paréntesis, regex y el resto de operadores devuelven null.
export function parseQuery(query: string): Pick<GroupRule, Term> | null {
  const found: Pick<GroupRule, Term> = {}
  let rest = query.trim()
  while (rest !== '') {
    const match = QUERY_TERM.exec(rest)
    if (match === null) return null
    const term = match[1] as Term
    const raw = match[2] ?? match[3]
    const value = term === 'tag' ? raw.replace(/^#/, '').toLowerCase() : raw
    if (value === '' || found[term] !== undefined) return null
    found[term] = value
    rest = rest.slice(match[0].length).trimStart()
  }
  return Object.keys(found).length === 0 ? null : found
}

function parseGroup(entry: unknown): { rule: GroupRule } | { reason: string; query: string } {
  const { query, color } = (typeof entry === 'object' && entry !== null ? entry : {}) as Record<string, unknown>
  if (typeof query !== 'string') return { reason: 'no query', query: '' }
  const rgb = (color as { rgb?: unknown } | undefined)?.rgb
  const hex = typeof rgb === 'number' ? rgbToHex(rgb) : null
  if (hex === null) return { reason: 'invalid colour', query }
  const terms = parseQuery(query)
  if (terms === null) return { reason: 'unsupported query', query }
  return { rule: { ...terms, label: query.trim(), color: hex } }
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
    if ('rule' in parsed) groups.push(parsed.rule)
    else ignored.push(`${parsed.query || '(group)'}: ${parsed.reason}`)
  }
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
    ignored,
  }
}
