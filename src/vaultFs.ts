import { promises as fs } from 'fs'
import * as path from 'path'
import type { NoteSource } from './graph'

const NOTE_EXT = '.md'
const MAX_SCAN_DEPTH = 16
const MAX_NOTES = 10_000

export function isHiddenName(name: string): boolean {
  return name.startsWith('.')
}

// Rutas relativas (con `/`) de todas las notas bajo `root`, ordenadas. Se
// saltan las entradas ocultas, lo que incluye `.obsidian/` y `.trash/`.
export async function listNotes(root: string): Promise<string[]> {
  const found: string[] = []
  await scanDirectory(root, '', 0, found)
  return found.sort()
}

async function scanDirectory(root: string, relativeDir: string, depth: number, found: string[]): Promise<void> {
  if (depth >= MAX_SCAN_DEPTH || found.length >= MAX_NOTES) return
  let entries
  try {
    entries = await fs.readdir(path.join(root, relativeDir), { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    if (isHiddenName(entry.name)) continue
    const relative = relativeDir === '' ? entry.name : `${relativeDir}/${entry.name}`
    if (entry.isDirectory()) {
      await scanDirectory(root, relative, depth + 1, found)
    } else if (entry.isFile() && entry.name.endsWith(NOTE_EXT)) {
      found.push(relative)
    }
  }
}

export interface DirectoryEntry {
  name: string
  isDirectory: boolean
}

// Un nivel de carpeta para el árbol: carpetas y notas visibles, carpetas primero.
export async function listDirectory(dir: string): Promise<DirectoryEntry[]> {
  let entries
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return []
  }
  const visible: DirectoryEntry[] = []
  for (const entry of entries) {
    if (isHiddenName(entry.name)) continue
    if (entry.isDirectory()) visible.push({ name: entry.name, isDirectory: true })
    else if (entry.isFile() && entry.name.endsWith(NOTE_EXT)) visible.push({ name: entry.name, isDirectory: false })
  }
  return visible.sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory) || a.name.localeCompare(b.name))
}

export async function readNotes(root: string): Promise<NoteSource[]> {
  const notes: NoteSource[] = []
  for (const relative of await listNotes(root)) {
    try {
      notes.push({ relative, text: await fs.readFile(path.join(root, relative), 'utf8') })
    } catch {
      continue
    }
  }
  return notes
}
