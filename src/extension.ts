import * as path from 'path'
import * as vscode from 'vscode'
import { CerebroView } from './cerebroView'
import { affectsVaultNotes, cerebroEnabled } from './config'
import { GraphView } from './graphView'
import { newNote, projectNote } from './noteCommands'
import { NotesTree, type TreeEntry } from './notesTree'
import { VaultState } from './vaultState'

const TREE_WATCH_DEBOUNCE_MS = 300

export function activate(context: vscode.ExtensionContext): void {
  const state = new VaultState(context.globalState)
  const tree = new NotesTree(state)
  const treeView = vscode.window.createTreeView('vaultNotes.notes', { treeDataProvider: tree })
  const graph = new GraphView(context.extensionUri, state)
  const cerebro = new CerebroView(context.extensionUri)
  graph.register(context)
  cerebro.register(context)

  const updateTreeHeader = (): void => {
    const vault = state.current()
    treeView.description = vault === undefined ? undefined : path.basename(vault)
  }
  const updateCerebroContext = (): void => {
    void vscode.commands.executeCommand('setContext', 'vaultNotes.cerebroEnabled', cerebroEnabled())
  }
  const refreshAll = (): void => {
    tree.refresh()
    graph.refresh()
  }

  updateTreeHeader()
  updateCerebroContext()

  const selectedEntry = (entry?: TreeEntry): TreeEntry | undefined => entry ?? treeView.selection[0]

  context.subscriptions.push(
    treeView,
    state.onDidChange(() => {
      updateTreeHeader()
      refreshAll()
      watchVault()
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (!affectsVaultNotes(event)) return
      updateCerebroContext()
      state.notifyChanged()
    }),
    vscode.workspace.onDidGrantWorkspaceTrust(updateCerebroContext),
    vscode.commands.registerCommand('vaultNotes.pickVault', () => state.pick()),
    vscode.commands.registerCommand('vaultNotes.newNote', (entry?: TreeEntry) => newNote(state, selectedEntry(entry))),
    vscode.commands.registerCommand('vaultNotes.projectNote', () => projectNote(state)),
    vscode.commands.registerCommand('vaultNotes.refresh', refreshAll),
    vscode.commands.registerCommand('vaultNotes.graphFromFolder', (folder?: vscode.Uri) => graph.graphFromFolder(folder)),
    vscode.commands.registerCommand('vaultNotes.cerebro.addUrl', () => cerebro.addUrl()),
    vscode.commands.registerCommand('vaultNotes.cerebro.addText', () => cerebro.addText()),
    vscode.commands.registerCommand('vaultNotes.cerebro.search', () => cerebro.search()),
    vscode.commands.registerCommand('vaultNotes.cerebro.refresh', () => cerebro.refreshPending()),
    vscode.commands.registerCommand('vaultNotes.cerebro.reindex', () => cerebro.reindex()),
  )

  let treeWatcher: vscode.FileSystemWatcher | undefined
  let treeTimer: NodeJS.Timeout | undefined
  const watchVault = (): void => {
    treeWatcher?.dispose()
    treeWatcher = undefined
    const vault = state.current()
    if (vault === undefined) return
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(vault), '**'))
    const scheduleTreeRefresh = (): void => {
      clearTimeout(treeTimer)
      treeTimer = setTimeout(() => tree.refresh(), TREE_WATCH_DEBOUNCE_MS)
    }
    watcher.onDidCreate(scheduleTreeRefresh)
    watcher.onDidDelete(scheduleTreeRefresh)
    treeWatcher = watcher
  }
  watchVault()
  context.subscriptions.push({
    dispose: () => {
      clearTimeout(treeTimer)
      treeWatcher?.dispose()
    },
  })
}

export function deactivate(): void {}
