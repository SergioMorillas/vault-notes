import * as path from 'path'
import * as vscode from 'vscode'
import type { VaultState } from './vaultState'
import { listDirectory } from './vaultFs'

export interface TreeEntry {
  uri: vscode.Uri
  isDirectory: boolean
}

export class NotesTree implements vscode.TreeDataProvider<TreeEntry> {
  private readonly changed = new vscode.EventEmitter<void>()
  readonly onDidChangeTreeData = this.changed.event

  constructor(private readonly state: VaultState) {}

  refresh(): void {
    this.changed.fire()
  }

  getTreeItem(entry: TreeEntry): vscode.TreeItem {
    const item = new vscode.TreeItem(
      path.basename(entry.uri.fsPath),
      entry.isDirectory ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None,
    )
    item.resourceUri = entry.uri
    item.contextValue = entry.isDirectory ? 'folder' : 'note'
    if (!entry.isDirectory) {
      item.command = { command: 'vscode.open', title: 'Open Note', arguments: [entry.uri] }
    }
    return item
  }

  async getChildren(entry?: TreeEntry): Promise<TreeEntry[]> {
    const directory = entry ? entry.uri.fsPath : this.state.current()
    if (directory === undefined) return []
    const children = await listDirectory(directory)
    return children.map((child) => ({
      uri: vscode.Uri.file(path.join(directory, child.name)),
      isDirectory: child.isDirectory,
    }))
  }
}
