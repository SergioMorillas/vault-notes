import { promises as fs } from 'fs'
import * as os from 'os'
import * as path from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { linkNotes } from '../src/graph'
import { listDirectory, listNotes, readNotes } from '../src/vaultFs'

let vault: string

async function write(relative: string, text: string): Promise<void> {
  const file = path.join(vault, relative)
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, text)
}

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'vault-notes-test-'))
})

afterEach(async () => {
  await fs.rm(vault, { recursive: true, force: true })
})

describe('vault scan', () => {
  it('reads the vault and skips hidden folders and non-notes', async () => {
    await write('Nota.md', '[[Otra]] [[Falta]]')
    await write('carpeta/Otra.md', '# Otra')
    await write('carpeta/imagen.png', 'png')
    await write('.obsidian/ignorada.md', '[[Nota]]')
    await write('.trash/vieja.md', '[[Nota]]')

    expect(await listNotes(vault)).toEqual(['Nota.md', 'carpeta/Otra.md'])

    const graph = linkNotes(await readNotes(vault))
    expect(graph.nodes.map((node) => node.label)).toEqual(['Nota', 'Otra', 'Falta'])
    expect(graph.nodes[2].ghost).toBe(true)
    expect(graph.nodes[1].folder).toBe('carpeta')
    expect(graph.edges).toHaveLength(2)
  })

  it('tree listing shows folders first and hides .obsidian, .trash and non-notes', async () => {
    await write('b.md', '')
    await write('a.md', '')
    await write('zeta/x.md', '')
    await write('.obsidian/app.json', '{}')
    await write('.trash/vieja.md', '')
    await write('imagen.png', 'png')

    expect(await listDirectory(vault)).toEqual([
      { name: 'zeta', isDirectory: true },
      { name: 'a.md', isDirectory: false },
      { name: 'b.md', isDirectory: false },
    ])
  })

  it('an unreadable root gives no notes', async () => {
    expect(await listNotes(path.join(vault, 'no-existe'))).toEqual([])
  })
})
