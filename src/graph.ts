// Grafo de enlaces de un conjunto de notas: un nodo por nota, nodos fantasma para
// enlaces a notas que no existen y los subconjuntos que muestra la vista
// (local, global y carpeta).

import { extractLinks, joinRelative, type LinkTarget } from './links'
import { extractTags } from './tags'

const NOTE_EXT = '.md'
const GHOST_PREFIX = 'ghost:'

export const MAX_GLOBAL_NODES = 5000
export const MAX_LOCAL_DEPTH = 2
export const MAX_FOLDER_DEPTH = 2

export interface NoteSource {
  relative: string
  text: string
}

export interface GraphNode {
  // Ruta relativa a la raíz del grafo para una nota; `ghost:<nombre>` para una que falta.
  key: string
  label: string
  folder: string
  ghost: boolean
  tags: string[]
}

export interface Graph {
  nodes: GraphNode[]
  // Pares no dirigidos (menor, mayor), ordenados.
  edges: Array<[number, number]>
  // Enlaces dirigidos origen → destino, sin duplicados ni autoenlaces.
  links: Array<[number, number]>
}

export type Mode = 'local' | 'global' | 'folder'

export interface Scope {
  mode: Mode
  depth: number
  // Filtro de carpeta en global; carpeta elegida en folder ('' = raíz).
  folder: string | null
  centerKey: string | null
}

export interface Visible {
  indices: number[]
  center: number | null
  notice: string | null
  // Notas de fuera de la carpeta elegida (solo en modo folder).
  outside: Set<number>
}

export function linkNotes(notes: NoteSource[]): Graph {
  const nodes: GraphNode[] = []
  const index = new NoteIndex()
  for (const note of notes) {
    index.add(note.relative, nodes.length)
    nodes.push({
      key: note.relative,
      label: fileStemOf(note.relative),
      folder: parentFolder(note.relative),
      ghost: false,
      tags: extractTags(note.text),
    })
  }

  const ghosts = new Map<string, number>()
  const linkKeys = new Set<string>()
  const links: Array<[number, number]> = []
  notes.forEach((note, source) => {
    for (const link of extractLinks(note.text)) {
      const target = index.resolve(link, parentFolder(note.relative)) ?? ghostNode(nodes, ghosts, link)
      const linkKey = `${source}:${target}`
      if (target === source || linkKeys.has(linkKey)) continue
      linkKeys.add(linkKey)
      links.push([source, target])
    }
  })
  return { nodes, edges: undirectedEdges(links), links }
}

function undirectedEdges(links: Array<[number, number]>): Array<[number, number]> {
  const unique = new Map<string, [number, number]>()
  for (const [from, to] of links) {
    const pair: [number, number] = [Math.min(from, to), Math.max(from, to)]
    unique.set(`${pair[0]}:${pair[1]}`, pair)
  }
  return [...unique.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1])
}

function ghostNode(nodes: GraphNode[], ghosts: Map<string, number>, link: LinkTarget): number {
  const name = fileStemOf(link.kind === 'wiki' ? link.name : link.path)
  const key = `${GHOST_PREFIX}${name.toLowerCase()}`
  const known = ghosts.get(key)
  if (known !== undefined) return known
  const position = nodes.length
  nodes.push({ key, label: name, folder: '', ghost: true, tags: [] })
  ghosts.set(key, position)
  return position
}

// Resuelve los enlaces como Obsidian: nombre de fichero sin extensión, sin
// distinguir mayúsculas; con varias coincidencias gana la ruta más corta.
class NoteIndex {
  // Ruta en minúsculas sin extensión, en el orden en que se añadieron las notas.
  private paths: Array<{ path: string; position: number }> = []
  private byStem = new Map<string, number[]>()

  add(relative: string, position: number): void {
    const withoutExt = stripNoteExt(relative).toLowerCase()
    const stem = withoutExt.slice(withoutExt.lastIndexOf('/') + 1)
    this.paths.push({ path: withoutExt, position })
    const sameStem = this.byStem.get(stem) ?? []
    sameStem.push(position)
    this.byStem.set(stem, sameStem)
  }

  resolve(link: LinkTarget, sourceFolder: string): number | null {
    if (link.kind === 'wiki') return this.resolveWiki(link.name.toLowerCase())
    const joined = joinRelative(sourceFolder, link.path)
    if (joined === null) return null
    const wanted = stripNoteExt(joined).toLowerCase()
    const found = this.paths.find((known) => known.path === wanted)
    return found ? found.position : null
  }

  private resolveWiki(name: string): number | null {
    const trimmed = name.replace(/^\/+|\/+$/g, '')
    if (!trimmed.includes('/')) {
      return this.shortest(this.byStem.get(trimmed) ?? [])
    }
    const suffix = `/${trimmed}`
    const matching = this.paths
      .filter((known) => known.path === trimmed || known.path.endsWith(suffix))
      .map((known) => known.position)
    return this.shortest(matching)
  }

  private shortest(candidates: number[]): number | null {
    let best: number | null = null
    for (const position of candidates) {
      if (best === null || this.pathLength(position) < this.pathLength(best)) best = position
    }
    return best
  }

  // Las notas se añaden primero y en orden: la posición de un nodo es su índice aquí.
  private pathLength(position: number): number {
    return this.paths[position].path.length
  }
}

export function indexOfKey(graph: Graph, key: string): number {
  return graph.nodes.findIndex((node) => node.key === key)
}

export function degrees(graph: Graph): number[] {
  const counts = new Array<number>(graph.nodes.length).fill(0)
  for (const [from, to] of graph.edges) {
    counts[from] += 1
    counts[to] += 1
  }
  return counts
}

// La nota y todo lo que está a `depth` enlaces, en cualquiera de los dos sentidos.
export function around(graph: Graph, center: number, depth: number): number[] {
  const neighbors = graph.nodes.map(() => [] as number[])
  for (const [from, to] of graph.edges) {
    neighbors[from].push(to)
    neighbors[to].push(from)
  }
  return reach(center === -1 ? [] : [center], neighbors, depth)
}

function reach(starts: number[], neighbors: number[][], depth: number): number[] {
  const distance = new Map<number, number>()
  const queue: number[] = []
  for (const start of starts) {
    distance.set(start, 0)
    queue.push(start)
  }
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head]
    const currentDistance = distance.get(current) as number
    if (currentDistance === depth) continue
    for (const next of neighbors[current]) {
      if (distance.has(next)) continue
      distance.set(next, currentDistance + 1)
      queue.push(next)
    }
  }
  return [...distance.keys()].sort((a, b) => a - b)
}

export function folders(graph: Graph): string[] {
  const unique = new Set(graph.nodes.filter((node) => !node.ghost).map((node) => node.folder))
  return [...unique].sort()
}

export function visible(graph: Graph, scope: Scope): Visible {
  if (scope.mode === 'local') return visibleLocal(graph, scope)
  if (scope.mode === 'folder') return visibleFolder(graph, scope.folder ?? '', scope.depth)
  return visibleGlobal(graph, scope.folder)
}

function visibleLocal(graph: Graph, scope: Scope): Visible {
  const center = scope.centerKey === null ? -1 : indexOfKey(graph, scope.centerKey)
  if (center === -1) {
    return { indices: [], center: null, notice: 'Open a note or press Current Note', outside: new Set() }
  }
  const depth = clamp(scope.depth, 1, MAX_LOCAL_DEPTH)
  return { indices: around(graph, center, depth), center, notice: null, outside: new Set() }
}

function visibleGlobal(graph: Graph, folder: string | null): Visible {
  if (folder === null) {
    if (graph.nodes.length <= MAX_GLOBAL_NODES) {
      const indices = graph.nodes.map((_, position) => position)
      return { indices, center: null, notice: null, outside: new Set() }
    }
    const notice = `${graph.nodes.length} nodes: pick a folder to draw (the limit is ${MAX_GLOBAL_NODES})`
    return { indices: [], center: null, notice, outside: new Set() }
  }
  const indices = inFolderWithGhosts(graph, folder)
  const notice = indices.length > MAX_GLOBAL_NODES ? `${indices.length} nodes in this folder: the view may be slow` : null
  return { indices, center: null, notice, outside: new Set() }
}

function isInside(node: GraphNode, folder: string): boolean {
  return folder === '' || node.folder === folder || node.folder.startsWith(`${folder}/`)
}

function notesInFolder(graph: Graph, folder: string): number[] {
  const chosen: number[] = []
  graph.nodes.forEach((node, position) => {
    if (!node.ghost && isInside(node, folder)) chosen.push(position)
  })
  return chosen
}

// Las notas de la carpeta (y subcarpetas) más los fantasmas a los que enlazan.
function inFolderWithGhosts(graph: Graph, folder: string): number[] {
  const chosen = new Set(notesInFolder(graph, folder))
  for (const [from, to] of graph.edges) {
    if (graph.nodes[from].ghost && chosen.has(to)) chosen.add(from)
    if (graph.nodes[to].ghost && chosen.has(from)) chosen.add(to)
  }
  return [...chosen].sort((a, b) => a - b)
}

// Grafo de una carpeta: sus notas (recursivo) y lo que enlazan, `depth` saltos
// siguiendo enlaces salientes. Lo de fuera de la carpeta va en `outside`.
function visibleFolder(graph: Graph, folder: string, depth: number): Visible {
  const base = notesInFolder(graph, folder)
  if (base.length === 0) {
    return { indices: [], center: null, notice: 'No notes in this folder', outside: new Set() }
  }
  const outgoing = graph.nodes.map(() => [] as number[])
  for (const [from, to] of graph.links) outgoing[from].push(to)
  const indices = reach(base, outgoing, clamp(depth, 1, MAX_FOLDER_DEPTH))
  const inside = new Set(base)
  const outside = new Set(indices.filter((position) => !inside.has(position)))
  const notice = indices.length > MAX_GLOBAL_NODES ? `${indices.length} nodes: the view may be slow` : null
  return { indices, center: null, notice, outside }
}

export interface PageNode {
  key: string
  label: string
  folder: string
  ghost: boolean
  outside: boolean
  degree: number
  // Solo con `withTags` y si la nota tiene alguna.
  tags?: string[]
}

export interface PageMessage {
  op: 'graph'
  mode: Mode
  depth: number
  folder: string | null
  folders: string[]
  center: number | null
  notice: string | null
  nodes: PageNode[]
  edges: Array<[number, number]>
}

// Solo los nodos visibles, con las aristas renumeradas a los índices de la
// página. `degree` cuenta el grafo entero.
export interface PageOptions {
  withTags: boolean
  showOrphans: boolean
}

const DEFAULT_PAGE_OPTIONS: PageOptions = { withTags: false, showOrphans: true }

// Las notas sin ningún enlace se quitan salvo la central del modo local.
function withoutOrphans(graph: Graph, shown: Visible): Visible {
  const counts = degrees(graph)
  const indices = shown.indices.filter((position) => counts[position] > 0 || position === shown.center)
  return { ...shown, indices }
}

export function pageMessage(
  graph: Graph,
  scope: Scope,
  visibleNodes: Visible,
  options: PageOptions = DEFAULT_PAGE_OPTIONS,
): PageMessage {
  const shown = options.showOrphans ? visibleNodes : withoutOrphans(graph, visibleNodes)
  const counts = degrees(graph)
  const pageIndex = new Map<number, number>()
  shown.indices.forEach((graphIndex, page) => pageIndex.set(graphIndex, page))
  const nodes = shown.indices.map((position) => {
    const node = graph.nodes[position]
    const pageNode: PageNode = {
      key: node.key,
      label: node.label,
      folder: node.folder,
      ghost: node.ghost,
      outside: shown.outside.has(position),
      degree: counts[position],
    }
    if (options.withTags && node.tags.length > 0) pageNode.tags = node.tags
    return pageNode
  })
  const edges: Array<[number, number]> = []
  for (const [from, to] of graph.edges) {
    const pageFrom = pageIndex.get(from)
    const pageTo = pageIndex.get(to)
    if (pageFrom !== undefined && pageTo !== undefined) edges.push([pageFrom, pageTo])
  }
  const center = shown.center === null ? null : (pageIndex.get(shown.center) ?? null)
  return {
    op: 'graph',
    mode: scope.mode,
    depth: scope.depth,
    folder: scope.folder,
    folders: folders(graph),
    center,
    notice: shown.notice,
    nodes,
    edges,
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

function stripNoteExt(path: string): string {
  return path.endsWith(NOTE_EXT) ? path.slice(0, -NOTE_EXT.length) : path
}

function parentFolder(relative: string): string {
  const slash = relative.lastIndexOf('/')
  return slash === -1 ? '' : relative.slice(0, slash)
}

function fileStemOf(path: string): string {
  return stripNoteExt(path.slice(path.lastIndexOf('/') + 1))
}
