import { describe, expect, it } from 'vitest'
import {
  MAX_GLOBAL_NODES,
  degrees,
  indexOfKey,
  linkNotes,
  pageMessage,
  visible,
  type Graph,
  type NoteSource,
  type Scope,
} from '../src/graph'

const note = (relative: string, text = ''): NoteSource => ({ relative, text })

function position(graph: Graph, label: string): number {
  const found = graph.nodes.findIndex((node) => node.label === label)
  expect(found, `node ${label}`).toBeGreaterThanOrEqual(0)
  return found
}

function linked(graph: Graph, from: string, to: string): boolean {
  const a = position(graph, from)
  const b = position(graph, to)
  return graph.edges.some(([x, y]) => x === Math.min(a, b) && y === Math.max(a, b))
}

function pointsTo(graph: Graph, from: string, to: string): boolean {
  const a = position(graph, from)
  const b = position(graph, to)
  return graph.links.some(([x, y]) => x === a && y === b)
}

function chain(): Graph {
  return linkNotes([note('a.md', '[[b]]'), note('b.md', '[[c]]'), note('c.md', '[[d]]'), note('d.md'), note('e.md')])
}

function labels(graph: Graph, scope: Scope): string[] {
  return visible(graph, scope).indices.map((index) => graph.nodes[index].label)
}

const local = (center: string, depth: number): Scope => ({ mode: 'local', depth, folder: null, centerKey: `${center}.md` })
const inFolder = (folder: string, depth: number): Scope => ({ mode: 'folder', depth, folder, centerKey: null })

describe('linkNotes', () => {
  it('links resolve by name ignoring case, alias and section', () => {
    const graph = linkNotes([
      note('Inicio.md', '[[proyecto|el proyecto]] y [[Tareas#hoy]]'),
      note('Proyecto.md'),
      note('carpeta/tareas.md'),
    ])

    expect(linked(graph, 'Inicio', 'Proyecto')).toBe(true)
    expect(linked(graph, 'Inicio', 'tareas')).toBe(true)
    expect(graph.nodes).toHaveLength(3)
  })

  it('ambiguous name picks the shortest path', () => {
    const graph = linkNotes([note('origen.md', '[[idea]]'), note('a/b/c/idea.md'), note('a/idea.md'), note('idea.md')])

    const chosen = indexOfKey(graph, 'idea.md')
    expect(graph.edges).toEqual([[0, chosen]])
  })

  it('link with a folder matches the path suffix', () => {
    const graph = linkNotes([note('origen.md', '[[b/idea]]'), note('a/idea.md'), note('b/idea.md')])

    expect(graph.edges).toEqual([[0, indexOfKey(graph, 'b/idea.md')]])
  })

  it('markdown links resolve relative to the note', () => {
    const graph = linkNotes([
      note('a/origen.md', '[x](../b/destino.md) [y](vecina.md)'),
      note('b/destino.md'),
      note('a/vecina.md'),
    ])

    expect(linked(graph, 'origen', 'destino')).toBe(true)
    expect(linked(graph, 'origen', 'vecina')).toBe(true)
  })

  it('missing notes become one shared ghost', () => {
    const graph = linkNotes([note('a.md', '[[Fantasma]] [x](fantasma.md)'), note('b.md', '[[fantasma]]')])

    const ghosts = graph.nodes.filter((node) => node.ghost)
    expect(ghosts).toHaveLength(1)
    expect(ghosts[0].key).toBe('ghost:fantasma')
    expect(graph.edges).toHaveLength(2)
  })

  it('self links and repeated links make no extra edges', () => {
    const graph = linkNotes([note('a.md', '[[a]] [[b]] [[b]]'), note('b.md', '[[a]]')])

    expect(graph.edges).toHaveLength(1)
    expect(graph.links).toHaveLength(2)
    expect(degrees(graph)).toEqual([1, 1])
  })
})

describe('local mode', () => {
  it('depth one has only direct neighbors in both directions', () => {
    expect(labels(chain(), local('b', 1))).toEqual(['a', 'b', 'c'])
  })

  it('depth two reaches neighbors of neighbors', () => {
    expect(labels(chain(), local('b', 2))).toEqual(['a', 'b', 'c', 'd'])
    expect(labels(chain(), local('a', 2))).toEqual(['a', 'b', 'c'])
  })

  it('without a known center it asks for a note', () => {
    const shown = visible(chain(), { mode: 'local', depth: 1, folder: null, centerKey: 'otro/lugar.md' })

    expect(shown.indices).toEqual([])
    expect(shown.notice).not.toBeNull()
  })
})

describe('global mode', () => {
  it('over the limit asks for a folder and then shows only it', () => {
    const notes = Array.from({ length: MAX_GLOBAL_NODES }, (_, number) => note(`grande/n${number}.md`))
    notes.push(note('chica/a.md', '[[b]] [[Falta]]'), note('chica/b.md'))
    const graph = linkNotes(notes)

    const all = visible(graph, { mode: 'global', depth: 1, folder: null, centerKey: null })
    const chosen = visible(graph, { mode: 'global', depth: 1, folder: 'chica', centerKey: null })

    expect(all.indices).toEqual([])
    expect(all.notice).toContain('pick a folder')
    expect(chosen.indices).toHaveLength(3)
    expect(chosen.notice).toBeNull()
  })
})

describe('pageMessage', () => {
  it('renumbers edges and uses whole graph degree', () => {
    const graph = chain()
    const scope = local('c', 1)

    const message = pageMessage(graph, scope, visible(graph, scope))

    expect(message.nodes).toHaveLength(3)
    expect(message.nodes[2].label).toBe('d')
    expect(message.nodes[1].degree).toBe(2)
    expect(message.center).toBe(1)
    expect(message.edges).toEqual([[0, 1], [1, 2]])
  })
})

describe('pageMessage options', () => {
  const global: Scope = { mode: 'global', depth: 1, folder: null, centerKey: null }

  it('drops orphan notes when showOrphans is off', () => {
    const graph = chain()
    const message = pageMessage(graph, global, visible(graph, global), { withTags: false, showOrphans: false })
    expect(message.nodes.map((node) => node.label)).toEqual(['a', 'b', 'c', 'd'])
    expect(message.edges).toEqual([[0, 1], [1, 2], [2, 3]])
  })

  it('keeps the centre note of a local graph even if it is an orphan', () => {
    const graph = chain()
    const scope = local('e', 1)
    const message = pageMessage(graph, scope, visible(graph, scope), { withTags: false, showOrphans: false })
    expect(message.nodes.map((node) => node.label)).toEqual(['e'])
  })

  it('sends tags only when asked and only for notes that have them', () => {
    const graph = linkNotes([note('a.md', '#idea [[b]]'), note('b.md')])
    const without = pageMessage(graph, global, visible(graph, global))
    expect(without.nodes[0].tags).toBeUndefined()
    const withTags = pageMessage(graph, global, visible(graph, global), { withTags: true, showOrphans: true })
    expect(withTags.nodes[0].tags).toEqual(['idea'])
    expect(withTags.nodes[1].tags).toBeUndefined()
  })
})

describe('folder mode', () => {
  function vault(): Graph {
    return linkNotes([
      note('docs/a.md', '[[b]] [[externa]] [[Falta]]'),
      note('docs/sub/b.md', '[[otra]]'),
      note('externa.md', '[[lejana]]'),
      note('otra.md'),
      note('lejana.md', '[[remota]]'),
      note('remota.md'),
      note('suelta.md', '[[a]]'),
    ])
  }

  it('shows the notes of the folder recursively plus what they link to', () => {
    expect(labels(vault(), inFolder('docs', 1))).toEqual(['a', 'b', 'externa', 'otra', 'Falta'])
  })

  it('does not follow links that point into the folder', () => {
    expect(labels(vault(), inFolder('docs', 1))).not.toContain('suelta')
  })

  it('marks notes outside the folder, ghosts included', () => {
    const graph = vault()
    const shown = visible(graph, inFolder('docs', 1))

    const outside = [...shown.outside].map((index) => graph.nodes[index].label).sort()
    expect(outside).toEqual(['Falta', 'externa', 'otra'])
  })

  it('depth two adds one more hop of outbound links', () => {
    const graph = vault()

    expect(labels(graph, inFolder('docs', 2))).toEqual(['a', 'b', 'externa', 'otra', 'lejana', 'Falta'])
    expect(labels(graph, inFolder('docs', 5))).not.toContain('remota')
  })

  it('an empty folder name means every note, with no outside nodes', () => {
    const graph = vault()
    const shown = visible(graph, inFolder('', 1))

    expect(shown.indices.filter((index) => !graph.nodes[index].ghost)).toHaveLength(7)
    expect([...shown.outside].map((index) => graph.nodes[index].label)).toEqual(['Falta'])
  })

  it('a folder without notes gives a notice', () => {
    const shown = visible(vault(), inFolder('vacia', 1))

    expect(shown.indices).toEqual([])
    expect(shown.notice).toBe('No notes in this folder')
  })

  it('page message flags outside nodes and keeps edges between visible ones', () => {
    const graph = vault()
    const scope = inFolder('docs', 1)

    const message = pageMessage(graph, scope, visible(graph, scope))

    expect(message.mode).toBe('folder')
    expect(message.nodes.map((node) => node.outside)).toEqual([false, false, true, true, true])
    expect(message.edges).toHaveLength(4)
  })

  it('resolution uses the whole graph, so links to notes outside the folder are not ghosts', () => {
    const graph = vault()

    expect(pointsTo(graph, 'a', 'externa')).toBe(true)
    expect(graph.nodes[position(graph, 'externa')].ghost).toBe(false)
  })
})
