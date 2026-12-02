import * as vscode from 'vscode'
import { NUMERIC_KEYS, sanitizeSettings, type GraphSettings, type SettingKey } from './graphSettings'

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

const GRAPH_SECTION = `${SECTION}.graph`
const VAULT_SECTIONS = [`${SECTION}.vaults`, `${SECTION}.projectNotesFolder`, `${SECTION}.cerebro`]

// Los ajustes del grafo no deben reconstruir el árbol ni releer el vault.
export function affectsVaultNotes(event: vscode.ConfigurationChangeEvent): boolean {
  return VAULT_SECTIONS.some((section) => event.affectsConfiguration(section))
}

export function affectsGraphSettings(event: vscode.ConfigurationChangeEvent): boolean {
  return event.affectsConfiguration(GRAPH_SECTION)
}

export function graphSettings(): GraphSettings {
  const graph = vscode.workspace.getConfiguration(GRAPH_SECTION)
  const raw: Partial<Record<SettingKey, unknown>> = { colorBy: graph.get('colorBy'), groups: graph.get('groups') }
  for (const key of NUMERIC_KEYS) raw[key] = graph.get(key)
  return sanitizeSettings(raw)
}

// Global salvo que el ajuste ya tenga valor en el workspace: ahí se quedaría tapado.
export async function writeGraphSetting(key: SettingKey, value: unknown): Promise<void> {
  const graph = vscode.workspace.getConfiguration(GRAPH_SECTION)
  const inWorkspace = graph.inspect(key)?.workspaceValue !== undefined
  const target = inWorkspace ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global
  await graph.update(key, value, target)
}
