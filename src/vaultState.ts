import * as path from 'path'
import * as vscode from 'vscode'
import { addConfiguredVault, configuredVaults } from './config'
import type { Mode } from './graph'

const KEY_VAULT = 'vaultNotes.lastVault'
const KEY_FOLDER = 'vaultNotes.lastFolder'
const KEY_GRAPH_MODE = 'vaultNotes.graphMode'

const ADD_VAULT_LABEL = '$(add) Add vault folder…'

interface VaultItem extends vscode.QuickPickItem {
  vault?: string
}

// Vault activo, última carpeta del grafo y modo del grafo, recordados en globalState.
export class VaultState {
  private readonly changed = new vscode.EventEmitter<void>()
  readonly onDidChange = this.changed.event

  constructor(private readonly memento: vscode.Memento) {}

  notifyChanged(): void {
    this.changed.fire()
  }

  current(): string | undefined {
    const vaults = configuredVaults()
    const stored = this.memento.get<string>(KEY_VAULT)
    if (stored !== undefined && vaults.includes(stored)) return stored
    return vaults[0]
  }

  async select(vault: string): Promise<void> {
    await this.memento.update(KEY_VAULT, vault)
    this.changed.fire()
  }

  // Devuelve false si se cancela.
  async pick(): Promise<boolean> {
    const vaults = configuredVaults()
    const items: VaultItem[] = vaults.map((vault) => ({
      label: path.basename(vault),
      description: vault,
      vault,
    }))
    items.push({ label: '', kind: vscode.QuickPickItemKind.Separator }, { label: ADD_VAULT_LABEL })
    const chosen = await vscode.window.showQuickPick(items, { title: 'Vault', placeHolder: 'Choose a vault' })
    if (chosen === undefined) return false
    if (chosen.vault !== undefined) {
      await this.select(chosen.vault)
      return true
    }
    return this.addVault()
  }

  private async addVault(): Promise<boolean> {
    const picked = await vscode.window.showOpenDialog({
      canSelectFolders: true,
      canSelectFiles: false,
      canSelectMany: false,
      openLabel: 'Use as vault',
    })
    if (picked === undefined || picked.length === 0) return false
    const vault = picked[0].fsPath
    await addConfiguredVault(vault)
    await this.select(vault)
    return true
  }

  lastFolder(): string | undefined {
    return this.memento.get<string>(KEY_FOLDER)
  }

  async setLastFolder(folder: string): Promise<void> {
    await this.memento.update(KEY_FOLDER, folder)
  }

  graphMode(): Mode {
    const stored = this.memento.get<Mode>(KEY_GRAPH_MODE)
    return stored === 'global' || stored === 'folder' ? stored : 'local'
  }

  async setGraphMode(mode: Mode): Promise<void> {
    await this.memento.update(KEY_GRAPH_MODE, mode)
  }
}
