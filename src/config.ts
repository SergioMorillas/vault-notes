import * as vscode from 'vscode'

const SECTION = 'vaultNotes'

function settings(): vscode.WorkspaceConfiguration {
  return vscode.workspace.getConfiguration(SECTION)
}

function trimTrailingSeparators(folder: string): string {
  return folder.trim().replace(/[/\\]+$/, '')
}

export function configuredVaults(): string[] {
  const vaults = settings().get<string[]>('vaults', [])
  return vaults.map(trimTrailingSeparators).filter((vault) => vault !== '')
}

export async function addConfiguredVault(vault: string): Promise<void> {
  const vaults = configuredVaults()
  if (vaults.includes(vault)) return
  await settings().update('vaults', [...vaults, vault], vscode.ConfigurationTarget.Global)
}

export function projectNotesFolder(): string {
  return settings().get<string>('projectNotesFolder', 'Proyectos').trim()
}

export function cerebroPath(): string {
  return settings().get<string>('cerebro.path', '').trim()
}

export function cerebroVault(): string {
  return trimTrailingSeparators(settings().get<string>('cerebro.vault', ''))
}

export function cerebroEnabled(): boolean {
  return vscode.workspace.isTrusted && cerebroPath() !== ''
}

export function affectsVaultNotes(event: vscode.ConfigurationChangeEvent): boolean {
  return event.affectsConfiguration(SECTION)
}
