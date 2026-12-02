// Filtros de Obsidian que ocultan notas del grafo: archivos excluidos (`app.json`) y la caja de
// búsqueda, `hideUnresolved` (`graph.json`). Sin dependencia de vscode.
// `showAttachments` no hace falta: el grafo nunca dibuja adjuntos.

import type { Graph } from './graph'
import { matchesSearch, type SearchQuery } from './searchQuery'

export interface GraphFilters {
  // Entradas de "Excluded files": `/regex/` o prefijo de ruta (carpeta, `raw/`, o inicio de nombre).
  ignore: string[]
  search: SearchQuery | null
  hideUnresolved: boolean
}

export const NO_FILTERS: GraphFilters = { ignore: [], search: null, hideUnresolved: false }

const REGEX_ENTRY = /^\/(.+)\/$/

export function parseIgnoreFilters(text: string): string[] {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return []
  }
  const entries = (raw as { userIgnoreFilters?: unknown } | null)?.userIgnoreFilters
  if (!Array.isArray(entries)) return []
  return entries.filter((entry): entry is string => typeof entry === 'string' && entry !== '')
}

function compileRegex(entry: string): RegExp | null {
  const source = REGEX_ENTRY.exec(entry)?.[1]
  if (source === undefined) return null
  try {
    return new RegExp(source)
  } catch {
    return null
  }
}

function isRegexEntry(entry: string): boolean {
  return REGEX_ENTRY.test(entry)
}

// Regex mal escritas: se ignoran, pero conviene avisar de cuáles.
export function invalidIgnoreEntries(entries: string[]): string[] {
  return entries.filter((entry) => isRegexEntry(entry) && compileRegex(entry) === null)
}

export function createIgnoreMatcher(entries: string[]): (relativePath: string) => boolean {
  const regexes: RegExp[] = []
  const prefixes: string[] = []
  for (const entry of entries) {
    if (!isRegexEntry(entry)) {
      prefixes.push(entry)
      continue
    }
    const regex = compileRegex(entry)
    if (regex !== null) regexes.push(regex)
  }
  return (relativePath) =>
    prefixes.some((prefix) => relativePath.startsWith(prefix)) || regexes.some((regex) => regex.test(relativePath))
}

export function hasFilters(filters: GraphFilters): boolean {
  return filters.ignore.length > 0 || filters.search !== null || filters.hideUnresolved
}

// Sin los nodos ocultos, con aristas y enlaces renumerados. Un fantasma sin ninguna nota que
// lo enlace ya no tiene razón de estar.
export function filterGraph(graph: Graph, filters: GraphFilters): Graph {
  if (!hasFilters(filters)) return graph
  const isIgnored = createIgnoreMatcher(filters.ignore)
  const keep = graph.nodes.map((node) => {
    if (node.ghost) return !filters.hideUnresolved
    if (isIgnored(node.key)) return false
    return filters.search === null || matchesSearch(filters.search, node)
  })
  dropOrphanGhosts(graph, keep)

  const newIndex = new Map<number, number>()
  const nodes = graph.nodes.filter((_, position) => keep[position])
  graph.nodes.forEach((_, position) => {
    if (keep[position]) newIndex.set(position, newIndex.size)
  })
  const renumber = (pairs: Array<[number, number]>): Array<[number, number]> => {
    const kept: Array<[number, number]> = []
    for (const [from, to] of pairs) {
      const newFrom = newIndex.get(from)
      const newTo = newIndex.get(to)
      if (newFrom !== undefined && newTo !== undefined) kept.push([newFrom, newTo])
    }
    return kept
  }
  return { nodes, edges: renumber(graph.edges), links: renumber(graph.links) }
}

function dropOrphanGhosts(graph: Graph, keep: boolean[]): void {
  const linkedGhosts = new Set<number>()
  for (const [from, to] of graph.edges) {
    if (graph.nodes[from].ghost && keep[to]) linkedGhosts.add(from)
    if (graph.nodes[to].ghost && keep[from]) linkedGhosts.add(to)
  }
  graph.nodes.forEach((node, position) => {
    if (node.ghost && !linkedGhosts.has(position)) keep[position] = false
  })
}
