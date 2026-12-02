import * as vscode from 'vscode'
import { NUMERIC_KEYS, type SettingKey } from './graphSettings'
import type { ObsidianGraph } from './obsidianGraph'
import { resolveSettings, type ExplicitSettings, type ResolvedSettings } from './resolveSettings'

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

const GRAPH_KEYS: SettingKey[] = ['colorBy', 'groups', ...NUMERIC_KEYS]

export function useObsidianSettings(): boolean {
  return vscode.workspace.getConfiguration(GRAPH_SECTION).get<boolean>('useObsidianSettings', true)
}

// Solo lo que el usuario puso a mano (usuario, workspace o carpeta); `get` mezclaría los valores por defecto.
function explicitGraphSettings(): ExplicitSettings {
  const graph = vscode.workspace.getConfiguration(GRAPH_SECTION)
  const explicit: ExplicitSettings = {}
  for (const key of GRAPH_KEYS) {
    const found = graph.inspect(key)
    const value = found?.workspaceFolderValue ?? found?.workspaceValue ?? found?.globalValue
    if (value !== undefined) explicit[key] = value
  }
  return explicit
}

export function graphSettings(obsidian: ObsidianGraph | null, ignore: string[]): ResolvedSettings {
  const imported = useObsidianSettings()
  return resolveSettings(explicitGraphSettings(), imported ? obsidian : null, imported ? ignore : [])
}

// Tras actualizar la extensión sin recargar la ventana, VS Code aún no conoce los ajustes nuevos
// y `update` falla. Un ajuste registrado siempre tiene valor por defecto.
export function isGraphSettingRegistered(key: SettingKey): boolean {
  return vscode.workspace.getConfiguration(GRAPH_SECTION).inspect(key)?.defaultValue !== undefined
}

// Global salvo que el ajuste ya tenga valor en el workspace: ahí se quedaría tapado.
export async function writeGraphSetting(key: SettingKey, value: unknown): Promise<void> {
  const graph = vscode.workspace.getConfiguration(GRAPH_SECTION)
  const inWorkspace = graph.inspect(key)?.workspaceValue !== undefined
  const target = inWorkspace ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global
  await graph.update(key, value, target)
}
