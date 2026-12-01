import { promises as fs } from 'fs'
import * as path from 'path'
import * as vscode from 'vscode'
import { projectNotesFolder } from './config'
import { isInside } from './folderContext'
import { normalizeNoteName, noteTitle, safeFileStem } from './noteNames'
import type { TreeEntry } from './notesTree'
import type { VaultState } from './vaultState'

async function openNote(file: string): Promise<void> {
  await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(file))
}

async function createIfMissing(file: string, text: string): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true })
  try {
    await fs.writeFile(file, text, { flag: 'wx' })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
  }
}

function requireVault(state: VaultState): string | undefined {
  const vault = state.current()
  if (vault === undefined) {
    void vscode.window.showWarningMessage('Vault Notes: no vault selected. Use "Vault Notes: Choose Vault".')
  }
  return vault
}

function targetFolder(vault: string, target: TreeEntry | undefined): string {
  if (target === undefined) return vault
  return target.isDirectory ? target.uri.fsPath : path.dirname(target.uri.fsPath)
}

// `target`: la carpeta del botón inline, o la selección del árbol; si no hay, la raíz del vault.
export async function newNote(state: VaultState, target: TreeEntry | undefined): Promise<void> {
  const vault = requireVault(state)
  if (vault === undefined) return
  const rawName = await vscode.window.showInputBox({ prompt: 'New note name' })
  if (rawName === undefined) return
  const fileName = normalizeNoteName(rawName)
  if (fileName === null) {
    void vscode.window.showWarningMessage('Vault Notes: invalid note name.')
    return
  }
  const file = path.join(targetFolder(vault, target), fileName)
  await createIfMissing(file, `# ${noteTitle(fileName)}\n`)
  await openNote(file)
}

export async function projectNote(state: VaultState): Promise<void> {
  const vault = requireVault(state)
  if (vault === undefined) return
  const projectName = vscode.workspace.workspaceFolders?.[0]?.name ?? vscode.workspace.name
  if (projectName === undefined) {
    void vscode.window.showWarningMessage('Vault Notes: no workspace is open.')
    return
  }
  const folder = path.resolve(vault, projectNotesFolder())
  if (!isInside(folder, vault)) {
    void vscode.window.showWarningMessage('Vault Notes: vaultNotes.projectNotesFolder must be inside the vault.')
    return
  }
  const stem = safeFileStem(projectName)
  const file = path.join(folder, `${stem}.md`)
  await createIfMissing(file, `# ${stem}\n`)
  await openNote(file)
}
